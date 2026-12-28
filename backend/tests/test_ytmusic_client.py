import json

import pytest
import requests
from ytmusicapi import YTMusic
from ytmusicapi.auth.types import AuthType
from ytmusicapi.exceptions import YTMusicServerError

from backend.sync import ytmusic_client
from backend.sync.errors import ProviderAuthError, ProviderError, ProviderWriteBlocked
from backend.sync.ytmusic_client import YTMusicClient, parse_browser_headers, parse_track

COOKIE = 'VISITOR=1; __Secure-3PAPISID=abc/def; SID=xyz'


class TestPaste:
    def test_header_lines(self):
        headers = parse_browser_headers(f'POST /youtubei/v1/browse HTTP/2\nHost: music.youtube.com\nCookie: {COOKIE}\n'
                                        'X-Goog-AuthUser: 2\nAuthorization: SAPISIDHASH 1_old\nSec-Fetch-Mode: cors')
        assert headers['cookie'] == COOKIE and headers['x-goog-authuser'] == '2'
        assert 'host' not in headers and 'sec-fetch-mode' not in headers and '1_old' not in headers['authorization']

    def test_chrome_puts_values_on_their_own_lines(self):
        headers = parse_browser_headers(f':authority\nmusic.youtube.com\ncookie\n{COOKIE}\nx-goog-authuser\n1')
        assert headers['cookie'] == COOKIE and headers['x-goog-authuser'] == '1'

    @pytest.mark.parametrize('command', [
        f"curl 'https://music.youtube.com/youtubei/v1/browse' \\\n  -H 'x-goog-authuser: 1' \\\n  -b '{COOKIE}' \\\n  --data-raw '{{}}'",
        f"curl 'https://music.youtube.com/x' -H 'X-Goog-AuthUser: 1' -H 'cookie: {COOKIE}'",
        f'curl ^"https://music.youtube.com/x^" ^\r\n  -H ^"x-goog-authuser: 1^" ^\r\n  -b ^"{COOKIE}^"',
    ])
    def test_copy_as_curl(self, command):
        headers = parse_browser_headers(command)
        assert headers['cookie'] == COOKIE and headers['x-goog-authuser'] == '1'

    @pytest.mark.parametrize('pasted, hint', [
        ('', 'Paste'), ('Host: music.youtube.com', 'no cookie'), ('cookie: A=1', 'signed-out'),
        ("curl 'https://music.youtube.com", 'cut off')])
    def test_says_what_is_wrong(self, pasted, hint):
        with pytest.raises(ValueError, match=hint):
            parse_browser_headers(pasted)

    def test_ytmusicapi_accepts_the_result_as_a_browser_sign_in(self):
        """Guards the contract with the library: the kept headers are enough to sign requests."""
        headers = {**parse_browser_headers(f'cookie: {COOKIE}'), 'x-goog-visitor-id': 'v'}
        api = YTMusic(auth=json.dumps(headers))
        assert api.auth_type == AuthType.BROWSER
        assert api.headers['authorization'].startswith('SAPISIDHASH 1')


@pytest.fixture
def api(monkeypatch):
    """A ytmusicapi stand-in: each method answers from its own list. Exceptions are raised."""
    class Api:
        def __init__(self):
            self.answers, self.calls, self.waits = {}, [], []

        def __getattr__(self, method):
            def call(*args, **kwargs):
                self.calls.append((method, args, kwargs))
                result = self.answers[method].pop(0)
                if isinstance(result, Exception):
                    raise result
                return result
            return call
    api = Api()
    monkeypatch.setattr(ytmusic_client.time, 'sleep', api.waits.append)
    return api


@pytest.fixture
def ytmusic(api):
    client = YTMusicClient('default_user', headers={'cookie': COOKIE})
    client._api = api
    return client


OK = {'status': 'STATUS_SUCCEEDED', 'playlistEditResults': []}
REJECTED = {'status': 'STATUS_FAILED'}


def http_error(status):
    return YTMusicServerError(f'Server returned HTTP {status}: Reason.\nmore')


def test_parse_track_reads_the_length_in_seconds():
    track = parse_track({'videoId': 'v', 'title': 'Tin Roof', 'artists': [{'name': 'Lark', 'id': None}],
                         'album': {'name': 'Attic'}, 'duration_seconds': 169, 'videoType': 'MUSIC_VIDEO_TYPE_ATV',
                         'thumbnails': [{'url': 'small'}, {'url': 'large'}]})
    assert (track.duration_ms, track.album, track.artists, track.image_url) == (169_000, 'Attic', ('Lark',), 'large')
    assert parse_track({'videoId': None, 'title': 'Deleted'}) is None
    assert parse_track({'videoId': 'v', 'title': 'Gone', 'isAvailable': False}) is None


def test_reads_whole_playlists(ytmusic, api):
    api.answers['get_playlist'] = [{'tracks': [{'videoId': 'v', 'title': 'a'}]}]
    assert len(ytmusic.get_tracks('PL')) == 1
    assert api.calls[0][2] == {'limit': None}


def test_does_not_write_to_playlists_it_cannot_edit(ytmusic, api):
    api.answers['get_library_playlists'] = [[
        {'playlistId': 'LM', 'title': 'Liked Music'}, {'playlistId': 'SE', 'title': 'Episodes'},
        {'playlistId': 'PL1', 'title': 'Mine', 'owned': True}, {'playlistId': 'PL2', 'title': 'Theirs', 'owned': False}]]
    assert [(p.name, p.owned) for p in ytmusic.get_playlists()] == [('Liked Music', False), ('Mine', True), ('Theirs', False)]


@pytest.mark.parametrize('result', [http_error(401), KeyError('header'), TypeError()])
def test_an_expired_session_is_recognised_however_it_shows(ytmusic, api, result):
    api.answers['get_account_info'] = [result]
    with pytest.raises(ProviderAuthError) as caught:
        ytmusic.check_session()
    assert caught.value.service == 'ytmusic'


def test_being_offline_is_not_an_expired_session(ytmusic, api):
    api.answers['get_account_info'] = [requests.ConnectionError()]
    with pytest.raises(ProviderError) as caught:
        ytmusic.check_session()
    assert not isinstance(caught.value, ProviderAuthError)


def test_a_rejected_batch_is_retried_one_by_one(ytmusic, api):
    api.answers['add_playlist_items'] = [REJECTED, OK, REJECTED, OK]
    result = ytmusic.add_tracks('PL', ['a', 'b', 'c'])
    assert result.added == ['a', 'c'] and list(result.refused) == ['b']


def test_a_single_refused_track_is_asked_once(ytmusic, api):
    api.answers['add_playlist_items'] = [REJECTED]
    assert list(ytmusic.add_tracks('PL', ['a']).refused) == ['a']


def test_waits_for_a_playlist_that_was_just_created(ytmusic, api):
    api.answers['add_playlist_items'] = [http_error(409), http_error(409), OK]
    assert ytmusic.add_tracks('PL', ['a']).added == ['a']
    assert api.waits == [2, 4]


def test_a_confirmation_dialog_stops_everything(ytmusic, api):
    api.answers['add_playlist_items'] = [{'actions': [{'showEngagementPanelEndpoint': {}}]}]
    with pytest.raises(ProviderWriteBlocked):
        ytmusic.add_tracks('PL', ['a', 'b'])
    assert len(api.calls) == 1


def test_create_playlist_returns_its_id_and_cleans_the_title(ytmusic, api):
    api.answers['create_playlist'] = ['PLnew', {'error': 1}]
    assert ytmusic.create_playlist('I <3 you') == 'PLnew'
    assert api.calls[0][1][0] == 'I 3 you'
    with pytest.raises(ProviderError):
        ytmusic.create_playlist('x')
