import json

import pytest
import requests

from backend.auth.token_manager import TokenManager
from backend.sync import spotify_client
from backend.sync.errors import ProviderAuthError, ProviderError, ProviderNotFound
from backend.sync.spotify_client import SpotifyClient, parse_track


def answer(status=200, body=None, **headers):
    response = requests.Response()
    response.status_code = status
    response._content = json.dumps(body).encode() if body is not None else b''
    response.headers.update({name.replace('_', '-'): value for name, value in headers.items()})
    return response


@pytest.fixture
def api(monkeypatch):
    """Answers requests from a list and records them. An exception in the list is raised."""
    class Api:
        def __init__(self):
            self.answers, self.requests, self.waits = [], [], []

        def request(self, method, url, headers=None, timeout=None, **kwargs):
            self.requests.append((method, url.removeprefix(spotify_client.API + '/'), kwargs))
            result = self.answers.pop(0)
            if isinstance(result, Exception):
                raise result
            return result
    api = Api()
    monkeypatch.setattr(spotify_client.requests, 'request', api.request)
    monkeypatch.setattr(spotify_client.time, 'sleep', api.waits.append)
    monkeypatch.setattr(TokenManager, 'get_access_token', lambda *a: 'token')
    api.refreshes = []
    monkeypatch.setattr(TokenManager, 'refresh_spotify_token', api.refreshes.append)
    return api


@pytest.fixture
def spotify(api):
    return SpotifyClient('default_user')


RAW = {'type': 'track', 'uri': 'spotify:track:1', 'name': 'Tin Roof', 'artists': [{'name': 'Lark'}], 'duration_ms': 1000,
       'album': {'name': 'Attic', 'images': [{'url': 'https://i/1'}]}, 'external_ids': {'isrc': 'QZ1'}}


def test_reads_every_page_of_the_items_endpoint(spotify, api):
    api.answers = [
        answer(body={'items': [{'item': RAW}, {'item': None}, {'track': {**RAW, 'uri': 'spotify:track:2'}}],
                     'next': f'{spotify_client.API}/playlists/p/items?offset=100'}),
        answer(body={'items': [{'item': {**RAW, 'type': 'episode'}}, {'item': {**RAW, 'is_local': True}}], 'next': None}),
    ]
    assert [t.id for t in spotify.get_tracks('p')] == ['spotify:track:1', 'spotify:track:2']
    assert [r[1] for r in api.requests] == ['playlists/p/items', 'playlists/p/items?offset=100']


def test_parse_track():
    track = parse_track(RAW)
    assert (track.name, track.artists, track.album, track.isrc, track.image_url) == ('Tin Roof', ('Lark',), 'Attic', 'QZ1', 'https://i/1')


def test_knows_which_playlists_are_the_users_own(spotify, api):
    api.answers = [answer(body={'id': 'me'}), answer(body={'items': [
        {'id': '1', 'name': 'Mine', 'owner': {'id': 'me'}}, {'id': '2', 'name': 'Theirs', 'owner': {'id': 'you'}}]})]
    assert [(p.name, p.owned) for p in spotify.get_playlists()] == [('Mine', True), ('Theirs', False)]


def test_search_stays_within_spotifys_limit(spotify, api):
    api.answers = [answer(body={'tracks': {'items': [RAW]}})]
    assert len(spotify.search('tin roof', limit=50)) == 1
    assert api.requests[0][2]['params']['limit'] == 10


def test_renews_an_expired_token_once(spotify, api):
    api.answers = [answer(401), answer(body={'id': 'me'})]
    spotify.check_session()
    assert api.refreshes == ['default_user']
    api.answers = [answer(401), answer(401)]
    with pytest.raises(ProviderAuthError):
        spotify.check_session()


def test_waits_as_long_as_spotify_asks(spotify, api):
    api.answers = [answer(429, Retry_After='7'), answer(body={'id': 'me'})]
    spotify.check_session()
    assert api.waits == [7]


@pytest.mark.parametrize('response', [
    answer(429, {'error': {'reason': 'QUOTA_EXCEEDED'}}, Retry_After='3'), answer(429, Retry_After='4000')])
def test_does_not_wait_for_a_used_up_quota(spotify, api, response):
    api.answers = [response]
    with pytest.raises(ProviderError):
        spotify.check_session()
    assert api.waits == []


def test_repeats_reads_but_never_a_write_that_may_have_happened(spotify, api):
    api.answers = [requests.Timeout(), answer(502), answer(body={'id': 'me'})]
    spotify.check_session()
    api.answers = [requests.Timeout()]
    with pytest.raises(ProviderError):
        spotify.add_tracks('p', ['spotify:track:1'])
    assert api.answers == []


def test_adds_in_batches_of_a_hundred(spotify, api):
    uris = [f'spotify:track:{n}' for n in range(150)]
    api.answers = [answer(201, {}), answer(201, {})]
    assert spotify.add_tracks('p', uris).added == uris
    assert [len(r[2]['json']['uris']) for r in api.requests] == [100, 50]


def test_one_bad_track_does_not_lose_the_rest_of_its_batch(spotify, api):
    bad = answer(400, {'error': {'message': 'Invalid track uri'}})
    api.answers = [bad, answer(201, {}), bad, answer(201, {})]
    result = spotify.add_tracks('p', ['a', 'b', 'c'])
    assert result.added == ['a', 'c'] and list(result.refused) == ['b']


def test_a_hidden_playlist_is_not_found(spotify, api):
    api.answers = [answer(403, {'error': {'message': 'Forbidden'}})]
    with pytest.raises(ProviderNotFound):
        spotify.get_tracks('p')


def test_creates_private_playlists(spotify, api):
    api.answers = [answer(201, {'id': 'new'})]
    assert spotify.create_playlist('Evening') == 'new'
    assert api.requests[0][:2] == ('POST', 'me/playlists') and api.requests[0][2]['json']['public'] is False
