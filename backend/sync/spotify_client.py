import time

import requests

from backend.auth.token_manager import TokenManager
from backend.sync.errors import ProviderAuthError, ProviderError, ProviderNotFound
from backend.sync.rate_limiter import RateLimiter
from backend.sync.types import AddResult, Playlist, Track

API = 'https://api.spotify.com/v1'
EXPIRED = 'Spotify no longer accepts the saved sign-in. Connect Spotify again.'
MAX_ATTEMPTS = 4
MAX_WAIT_SECONDS = 60


def parse_track(raw) -> Track | None:
    """A Spotify track object as a Track, or None for podcasts, local files and removed tracks."""
    if not raw or raw.get('is_local') or raw.get('type', 'track') != 'track' or not raw.get('uri'):
        return None
    album = raw.get('album') or {}
    images = album.get('images') or []
    return Track(
        id=raw['uri'],
        name=raw.get('name') or '',
        artists=tuple(a['name'] for a in raw.get('artists') or [] if a.get('name')),
        album=album.get('name'),
        duration_ms=int(raw.get('duration_ms') or 0),
        image_url=images[0].get('url') if images else None,
        isrc=(raw.get('external_ids') or {}).get('isrc'),
    )


class SpotifyClient:
    """Spotify Web API: token refresh, rate limits and paging, returning Track and Playlist."""

    service = 'spotify'
    add_batch_size = 100

    def __init__(self, user_id: str):
        self.user_id = user_id
        self.rate_limiter = RateLimiter.shared(100, 'spotify')
        self._account_id = None

    def _request(self, method: str, path: str, **kwargs) -> dict:
        url = path if path.startswith('https://') else f'{API}/{path}'
        refreshed = False
        for attempt in range(1, MAX_ATTEMPTS + 1):
            self.rate_limiter.wait_if_needed()
            token = TokenManager.get_access_token(self.user_id, 'spotify')
            try:
                response = requests.request(
                    method, url, headers={'Authorization': f'Bearer {token}'}, timeout=30, **kwargs
                )
            except requests.RequestException as error:
                # A write that timed out may still have happened, so only reads are repeated.
                if method == 'GET' and attempt < MAX_ATTEMPTS:
                    time.sleep(attempt)
                    continue
                raise ProviderError('Could not reach Spotify.') from error

            status = response.status_code
            if status == 401 and not refreshed:
                refreshed = True
                TokenManager.refresh_spotify_token(self.user_id)
                continue
            if status == 401:
                raise ProviderAuthError(EXPIRED, self.service)
            if status == 429:
                wait = _retry_after(response)
                if _error_reason(response) == 'QUOTA_EXCEEDED':
                    raise ProviderError("Spotify's request quota for this app is used up. Try again later.")
                if attempt < MAX_ATTEMPTS and wait <= MAX_WAIT_SECONDS:
                    time.sleep(wait)
                    continue
                raise ProviderError(f'Spotify asked MuSync to slow down for {wait} seconds. Try again later.')
            if status >= 500 and method == 'GET' and attempt < MAX_ATTEMPTS:
                time.sleep(attempt)
                continue
            if status in (403, 404):
                raise ProviderNotFound(f'Spotify refused the request (HTTP {status}): {_error_text(response)}')
            if status >= 400:
                raise ProviderError(f'Spotify answered HTTP {status}: {_error_text(response)}')
            return response.json() if response.content else {}
        raise ProviderError('Spotify kept failing. Try again later.')

    def _pages(self, path: str, params: dict):
        page = self._request('GET', path, params=params)
        while True:
            yield from page.get('items') or []
            if not page.get('next'):
                return
            page = self._request('GET', page['next'])

    def check_session(self) -> str:
        """Prove the sign-in works and return the account name."""
        me = self._request('GET', 'me')
        self._account_id = me.get('id')
        return me.get('display_name') or me.get('id') or 'Spotify account'

    def get_playlists(self) -> list:
        if self._account_id is None:
            self.check_session()
        return [
            Playlist(
                id=raw['id'],
                name=raw.get('name') or 'Untitled',
                description=raw.get('description') or '',
                owned=(raw.get('owner') or {}).get('id') == self._account_id,
            )
            for raw in self._pages('me/playlists', {'limit': 50})
            if raw and raw.get('id')
        ]

    def get_tracks(self, playlist_id: str) -> list:
        # Entries hold the track under "item"; "track" is the older name for the same thing.
        entries = self._pages(f'playlists/{playlist_id}/items', {'limit': 100})
        tracks = (parse_track(entry.get('item') or entry.get('track')) for entry in entries if entry)
        return [track for track in tracks if track]

    def search(self, query: str, limit: int = 10) -> list:
        # Spotify caps search at 10 results a page.
        data = self._request('GET', 'search', params={'q': query, 'type': 'track', 'limit': min(limit, 10)})
        tracks = (parse_track(raw) for raw in (data.get('tracks') or {}).get('items') or [])
        return [track for track in tracks if track]

    def create_playlist(self, name: str, description: str = '') -> str:
        body = {'name': name, 'description': description or '', 'public': False}
        return self._request('POST', 'me/playlists', json=body)['id']

    def add_tracks(self, playlist_id: str, uris: list) -> AddResult:
        """Append tracks. Spotify takes or rejects a batch whole, so a rejected one is retried singly."""
        result = AddResult()
        for start in range(0, len(uris), self.add_batch_size):
            batch = uris[start:start + self.add_batch_size]
            try:
                self._request('POST', f'playlists/{playlist_id}/items', json={'uris': batch})
                result.added.extend(batch)
            except (ProviderAuthError, ProviderNotFound):
                raise
            except ProviderError as error:
                if 'HTTP 400' not in str(error):
                    raise
                if len(batch) == 1:
                    result.refused[batch[0]] = str(error)
                    continue
                for uri in batch:
                    single = self.add_tracks(playlist_id, [uri])
                    result.added.extend(single.added)
                    result.refused.update(single.refused)
        return result


def _retry_after(response) -> int:
    try:
        return max(1, int(response.headers.get('Retry-After', 5)))
    except ValueError:
        return 5


def _error_body(response) -> dict:
    try:
        error = response.json().get('error')
    except (ValueError, AttributeError):
        return {}
    return error if isinstance(error, dict) else {'message': error}


def _error_reason(response) -> str | None:
    return _error_body(response).get('reason')


def _error_text(response) -> str:
    return _error_body(response).get('message') or 'no reason given'
