"""YouTube Music through ytmusicapi, signed in with the user's own browser session.

Google offers no public API for YouTube Music, and ytmusicapi's OAuth sign-in stopped
working upstream. What works is what a browser does: send the session cookie. The user copies
the request headers of one music.youtube.com request and MuSync keeps the few it needs.
"""
import json
import re
import shlex
import time

import requests
from ytmusicapi import YTMusic
from ytmusicapi.exceptions import YTMusicError
from ytmusicapi.helpers import sapisid_from_cookie

from backend.auth.token_manager import TokenManager
from backend.sync.errors import ProviderAuthError, ProviderError, ProviderNotFound, ProviderWriteBlocked
from backend.sync.rate_limiter import RateLimiter
from backend.sync.types import AddResult, Playlist, Track

ORIGIN = 'https://music.youtube.com'
KEPT_HEADERS = ('cookie', 'x-goog-authuser', 'x-goog-visitor-id', 'x-goog-pageid', 'user-agent')
EXPIRED = 'YouTube Music no longer accepts the saved sign-in. Connect YouTube Music again.'
# Playlists YouTube Music makes itself. Saved podcast episodes are not music.
EPISODES_PLAYLIST = 'SE'
LIKED_PLAYLIST = 'LM'
CONFLICT_WAITS = (2, 4, 8, 16)


def parse_browser_headers(pasted: str) -> dict:
    """Turn what a browser's "Copy request headers" or "Copy as cURL" gives into the headers we need.

    Everything else in the paste is dropped, so nothing is stored that the app does not use.
    Raises ValueError with a message for the user when the paste is not usable.
    """
    text = (pasted or '').strip()
    if not text:
        raise ValueError('Paste the request headers first.')
    found = _from_curl(text) if text.lower().startswith('curl') else _from_lines(text)
    headers = {name: found[name] for name in KEPT_HEADERS if found.get(name)}

    if 'cookie' not in headers:
        raise ValueError('There is no cookie in what you pasted. Copy the request headers of a "browse" request.')
    try:
        sapisid_from_cookie(headers['cookie'])
    except KeyError:
        raise ValueError('The cookie is from a signed-out page. Sign in to music.youtube.com and copy again.')

    headers.setdefault('x-goog-authuser', '0')
    headers['origin'] = ORIGIN
    # ytmusicapi recognises a browser sign-in by this scheme and signs every request itself.
    headers['authorization'] = 'SAPISIDHASH computed-per-request'
    headers['content-type'] = 'application/json'
    headers['accept'] = '*/*'
    return headers


def _from_curl(text: str) -> dict:
    # Undo the line continuations of the bash (\) and Windows cmd (^) variants.
    text = re.sub(r'[\\^]\r?\n', ' ', text)
    if '^"' in text:
        text = re.sub(r'\^(.)', r'\1', text)
    text = re.sub(r"\$'", "'", text)
    try:
        words = shlex.split(text)
    except ValueError:
        raise ValueError('That cURL command is cut off. Copy it again.')
    found = {}
    for flag, value in zip(words, words[1:]):
        if flag in ('-H', '--header') and ':' in value:
            name, content = value.split(':', 1)
            found[name.strip().lower()] = content.strip()
        elif flag in ('-b', '--cookie'):
            found['cookie'] = value.strip()
    return found


def _from_lines(text: str) -> dict:
    """Read "name: value" lines, and Chrome's variant with the value on the line below the name."""
    found, waiting = {}, None
    for line in (line.strip() for line in text.splitlines()):
        if not line:
            continue
        lowered = line.rstrip(':').lower()
        if waiting:
            found.setdefault(waiting, line)
            waiting = None
        elif lowered in KEPT_HEADERS:
            waiting = lowered
        elif ':' in line and not line.startswith(':'):
            name, content = line.split(':', 1)
            found.setdefault(name.strip().lower(), content.strip())
    return found


def parse_track(raw) -> Track | None:
    """A ytmusicapi song or playlist item as a Track, or None if it can no longer be played."""
    if not raw or not raw.get('videoId') or raw.get('isAvailable') is False:
        return None
    album = raw.get('album')
    thumbnails = raw.get('thumbnails') or []
    return Track(
        id=raw['videoId'],
        name=raw.get('title') or '',
        artists=tuple(a['name'] for a in raw.get('artists') or [] if a and a.get('name')),
        album=album.get('name') if isinstance(album, dict) else album or None,
        duration_ms=int(raw.get('duration_seconds') or 0) * 1000,
        image_url=thumbnails[-1].get('url') if thumbnails else None,
        video_type=raw.get('videoType'),
    )


class YTMusicClient:
    """YouTube Music for one user, returning the same types as SpotifyClient."""

    service = 'ytmusic'
    add_batch_size = 50

    def __init__(self, user_id: str, headers: dict = None):
        self.user_id = user_id
        self._headers = headers
        self.rate_limiter = RateLimiter.shared(60, 'ytmusic')
        self._api = None

    def _connect(self) -> YTMusic:
        if self._api is None:
            headers = self._headers or TokenManager.get_ytmusic_headers(self.user_id)
            if not headers:
                raise ProviderAuthError('YouTube Music is not connected.', self.service)
            self._api = YTMusic(auth=json.dumps(headers))
        return self._api

    def _call(self, method: str, *args, **kwargs):
        self.rate_limiter.wait_if_needed()
        try:
            return getattr(self._connect(), method)(*args, **kwargs)
        except requests.RequestException as error:
            raise ProviderError('Could not reach YouTube Music.') from error
        except YTMusicError as error:
            message = str(error)
            if 'HTTP 401' in message:
                raise ProviderAuthError(EXPIRED, self.service) from error
            if 'HTTP 404' in message:
                raise ProviderNotFound('YouTube Music could not find that playlist.') from error
            raise ProviderError(f'YouTube Music refused the request: {" ".join(message.split())}') from error
        except (KeyError, IndexError, TypeError, ValueError) as error:
            # ytmusicapi reads undocumented responses; a new page layout shows up as one of these.
            raise ProviderError('YouTube Music sent an answer ytmusicapi could not read. It may need an update.') from error

    def check_session(self) -> str:
        """Prove the sign-in works and return the account name.

        An expired cookie does not always fail: YouTube Music can answer as if nobody was signed
        in, with an empty library. Only a signed-in session has an account name, so ask for that.
        """
        try:
            return self._call('get_account_info')['accountName']
        except (ProviderAuthError, KeyError, TypeError):
            raise ProviderAuthError(EXPIRED, self.service)
        except ProviderError as error:
            if isinstance(error.__cause__, (KeyError, IndexError, TypeError)):
                raise ProviderAuthError(EXPIRED, self.service) from error
            raise

    def get_playlists(self) -> list:
        playlists = []
        for raw in self._call('get_library_playlists', limit=None):
            playlist_id = raw.get('playlistId')
            if not playlist_id or playlist_id == EPISODES_PLAYLIST:
                continue
            playlists.append(Playlist(
                id=playlist_id,
                name=raw.get('title') or 'Untitled',
                description=raw.get('description') or '',
                owned=bool(raw.get('owned', True)) and playlist_id != LIKED_PLAYLIST,
            ))
        return playlists

    def get_tracks(self, playlist_id: str) -> list:
        tracks = (parse_track(raw) for raw in self._call('get_playlist', playlist_id, limit=None)['tracks'])
        return [track for track in tracks if track]

    def search(self, query: str, limit: int = 10) -> list:
        tracks = (parse_track(raw) for raw in self._call('search', query, filter='songs', limit=limit))
        return [track for track in tracks if track][:limit]

    def create_playlist(self, name: str, description: str = '') -> str:
        # YouTube Music does not accept angle brackets in a title.
        created = self._call('create_playlist', re.sub(r'[<>]', '', name), description or '')
        if not isinstance(created, str):
            raise ProviderError('YouTube Music did not create the playlist.')
        return created

    def add_tracks(self, playlist_id: str, video_ids: list) -> AddResult:
        """Append tracks, confirming each batch.

        YouTube Music rejects a whole batch when one track in it is a problem (already there, not
        playable), so a rejected batch is retried one track at a time to save the rest.
        """
        result = AddResult()
        for start in range(0, len(video_ids), self.add_batch_size):
            batch = video_ids[start:start + self.add_batch_size]
            if self._add(playlist_id, batch):
                result.added.extend(batch)
                continue
            for video_id in batch if len(batch) > 1 else []:
                if self._add(playlist_id, [video_id]):
                    result.added.append(video_id)
                else:
                    result.refused[video_id] = 'YouTube Music refused to add this track.'
            if len(batch) == 1:
                result.refused[batch[0]] = 'YouTube Music refused to add this track.'
        return result

    def _add(self, playlist_id: str, video_ids: list) -> bool:
        for wait in (*CONFLICT_WAITS, None):
            try:
                answer = self._call('add_playlist_items', playlist_id, video_ids)
                break
            except ProviderError as error:
                message = str(error)
                # A playlist created moments ago answers 409 until YouTube has finished with it.
                if 'HTTP 409' in message and wait is not None:
                    time.sleep(wait)
                    continue
                if 'HTTP 400' in message:
                    return False
                raise
        if isinstance(answer, dict) and 'SUCCEEDED' in str(answer.get('status', '')):
            return True
        if 'showEngagementPanelEndpoint' in json.dumps(answer):
            raise ProviderWriteBlocked(
                'YouTube Music is asking for a confirmation in the browser before it accepts changes. '
                'Open music.youtube.com, add any song to a playlist, then sync again.'
            )
        return False
