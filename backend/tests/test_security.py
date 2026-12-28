"""Hosted mode: who may do what, and what never leaks."""
import datetime
import os
import subprocess
import sys
from urllib.parse import parse_qs, urlparse

import jwt
import pytest

from backend import config
from backend.auth import throttle
from backend.auth.routes import make_connect_ticket
from backend.database import FailedTrack, ScheduledJob, SyncJob, User, db


@pytest.fixture
def hosted(app, monkeypatch):
    monkeypatch.setattr('backend.auth.auth_middleware.HOSTED_MODE', True)
    monkeypatch.setattr('backend.auth.routes.HOSTED_MODE', True)
    monkeypatch.setattr(config, 'ALLOW_YTMUSIC_BROWSER_LOGIN', False)
    monkeypatch.setattr('backend.auth.routes.login_throttle', throttle.LoginThrottle())
    return app.test_client()


@pytest.fixture
def alice(hosted):
    return register(hosted, 'alice')


@pytest.fixture
def mallory(hosted):
    return register(hosted, 'mallory')


def register(client, name):
    data = client.post('/auth/register', json={'username': name, 'password': 'long-enough'}).get_json()
    return {'id': data['user_id'], 'headers': {'Authorization': f"Bearer {data['token']}"}}


def test_register_and_sign_in(hosted):
    register(hosted, 'alice')
    assert hosted.post('/auth/login', json={'username': 'alice', 'password': 'long-enough'}).status_code == 200
    assert hosted.post('/auth/login', json={'username': 'alice', 'password': 'wrong-password'}).status_code == 401
    assert hosted.post('/auth/register', json={'username': 'alice', 'password': 'long-enough'}).status_code == 400
    assert hosted.post('/auth/register', json={'username': 'bob', 'password': 'short'}).status_code == 400
    assert hosted.post('/auth/login', data='nonsense').status_code == 400


def test_registration_is_closed_on_a_self_hosted_server(client):
    assert client.post('/auth/register', json={'username': 'a', 'password': 'long-enough'}).status_code == 400


def test_every_api_route_needs_a_session(app, hosted):
    open_routes = {'/api/health', '/api/ready'}
    checked = 0
    for rule in app.url_map.iter_rules():
        if not rule.rule.startswith('/api/') or rule.rule in open_routes:
            continue
        address = rule.rule.replace('<', '').replace('>', '')
        for method in rule.methods - {'HEAD', 'OPTIONS'}:
            assert hosted.open(address, method=method, json={}).status_code == 401, f'{method} {address}'
            checked += 1
    assert checked >= 17


def test_bad_tokens_are_refused(hosted, alice):
    def status(payload, key=config.SECRET_KEY, algorithm='HS256'):
        token = jwt.encode(payload, key, algorithm=algorithm)
        return hosted.get('/api/auth/status', headers={'Authorization': f'Bearer {token}'}).status_code
    now = datetime.datetime.now(datetime.timezone.utc)
    assert status({'user_id': alice['id'], 'exp': now + datetime.timedelta(hours=1)}) == 200
    assert status({'user_id': alice['id'], 'exp': now - datetime.timedelta(hours=1)}) == 401
    assert status({'user_id': 'nobody', 'exp': now + datetime.timedelta(hours=1)}) == 401
    assert status({'user_id': alice['id']}, key='another-key-that-is-long-enough-to-use') == 401
    assert status({'user_id': alice['id']}, key=None, algorithm='none') == 401


def test_nobody_reaches_another_users_records(hosted, alice, mallory):
    job = SyncJob(user_id=alice['id'], job_type='sync', source_service='spotify', target_service='ytmusic', status='success')
    schedule = ScheduledJob(user_id=alice['id'], job_id='j', name='n', source_service='spotify',
                            target_service='ytmusic', schedule_interval_minutes=60)
    db.session.add_all([job, schedule])
    db.session.commit()
    track = FailedTrack(sync_job_id=job.id, track_name='t', artist_names='a')
    db.session.add(track)
    db.session.commit()
    requests = [
        ('GET', f'/api/jobs/{job.id}'), ('POST', f'/api/jobs/{job.id}/cancel'), ('GET', f'/api/sync/review/{job.id}'),
        ('POST', f'/api/sync/resolve/{track.id}'), ('POST', f'/api/sync/dismiss/{track.id}'),
        ('PUT', f'/api/scheduler/jobs/{schedule.id}'), ('DELETE', f'/api/scheduler/jobs/{schedule.id}'),
    ]
    for method, address in requests:
        assert hosted.open(address, method=method, json={}, headers=mallory['headers']).status_code == 404, address
    for address in (f"/api/jobs/user/{alice['id']}", f"/api/scheduler/jobs/{alice['id']}"):
        assert hosted.get(address, headers=mallory['headers']).status_code == 403
    assert db.session.get(ScheduledJob, schedule.id) is not None


def test_browser_sign_in_for_ytmusic_is_off_unless_the_host_allows_it(hosted, alice):
    assert hosted.post('/api/connections/ytmusic', json={'headers': 'x'}, headers=alice['headers']).status_code == 403


class TestConnectingSpotify:
    def test_a_user_id_in_the_address_is_not_enough(self, hosted, alice):
        assert hosted.get(f"/auth/spotify/login?user_id={alice['id']}").status_code == 400

    def test_a_ticket_identifies_the_user(self, hosted, alice):
        ticket = hosted.post('/api/connections/spotify/ticket', headers=alice['headers']).get_json()['ticket']
        response = hosted.get('/auth/spotify/login', query_string={'ticket': ticket})
        assert response.headers['Location'].startswith('https://accounts.spotify.com/authorize?')
        with hosted.session_transaction() as session:
            assert session['user_id'] == alice['id']

    def test_tickets_cannot_be_changed_or_kept(self, hosted, alice, monkeypatch):
        ticket = make_connect_ticket(alice['id'])
        assert hosted.get('/auth/spotify/login', query_string={'ticket': ticket + 'x'}).status_code == 400
        import itsdangerous.timed
        later = itsdangerous.timed.time.time() + 120
        monkeypatch.setattr(itsdangerous.timed.time, 'time', lambda: later)
        assert hosted.get('/auth/spotify/login', query_string={'ticket': ticket}).status_code == 400

    def test_moves_to_the_address_registered_with_spotify(self, client, user, monkeypatch):
        monkeypatch.setattr(config, 'AUTH_BASE_URL', 'http://127.0.0.1:5001')
        first = client.get('/auth/spotify/login', base_url='http://localhost:5001')
        assert first.headers['Location'].startswith('http://127.0.0.1:5001/auth/spotify/login')
        second = client.get('/auth/spotify/login', base_url='http://127.0.0.1:5001')
        asked = parse_qs(urlparse(second.headers['Location']).query)
        assert asked['redirect_uri'] == ['http://127.0.0.1:5001/auth/spotify/callback']


def test_the_session_is_returned_where_servers_cannot_log_it(app, hosted):
    from backend.auth.routes import _signed_in
    user = User(id='github_1', username='a&b=c')
    with app.test_request_context():
        address = urlparse(_signed_in(user).headers['Location'])
    assert address.query == ''
    assert parse_qs(address.fragment)['username'] == ['a&b=c']


def test_other_websites_may_not_call_the_api(client):
    assert 'Access-Control-Allow-Origin' not in client.get('/api/health', headers={'Origin': 'https://evil.example'}).headers
    allowed = client.get('/api/health', headers={'Origin': 'http://localhost:3000'}).headers
    assert allowed['Access-Control-Allow-Origin'] == 'http://localhost:3000'


def test_security_headers(client):
    headers = client.get('/api/health').headers
    assert headers['X-Frame-Options'] == 'DENY' and headers['X-Content-Type-Options'] == 'nosniff'


@pytest.mark.parametrize('missing', ['SECRET_KEY', 'MASTER_PASSWORD'])
def test_hosted_mode_refuses_to_start_with_default_secrets(missing, tmp_path):
    settings = {**os.environ, 'HOSTED_MODE': 'true', missing: ''}
    result = subprocess.run([sys.executable, '-c', 'import backend.config'], env=settings, capture_output=True, text=True)
    assert result.returncode != 0 and missing in result.stderr


def test_connecting_spotify_without_an_app_leads_to_the_settings(client, monkeypatch):
    from backend.auth.token_manager import TokenManager
    monkeypatch.setattr(TokenManager, 'get_spotify_credentials', staticmethod(lambda user_id: ('', '')))
    response = client.get('/auth/spotify/login', base_url='http://127.0.0.1:5001')
    assert response.headers['Location'].endswith('/?auth=spotify_setup')


def test_guessing_a_password_is_stopped_for_that_name_only(hosted, alice, mallory):
    def sign_in(name, password):
        return hosted.post('/auth/login', json={'username': name, 'password': password}).status_code

    assert [sign_in('alice', f'guess-{n}') for n in range(throttle.MAX_FAILURES)] == [401] * throttle.MAX_FAILURES
    assert sign_in('ALICE', 'another') == 429
    assert sign_in('alice', 'long-enough') == 429  # even the right one, or guessing would still pay off
    assert sign_in('mallory', 'long-enough') == 200


def test_a_successful_sign_in_clears_the_count(hosted, alice):
    for _ in range(2):
        for n in range(throttle.MAX_FAILURES - 1):
            hosted.post('/auth/login', json={'username': 'alice', 'password': f'guess-{n}'})
        assert hosted.post('/auth/login', json={'username': 'alice', 'password': 'long-enough'}).status_code == 200


def test_processes_share_the_count_through_redis():
    address = os.getenv('TEST_REDIS_URL')
    if not address:
        pytest.skip('TEST_REDIS_URL is not set')
    import redis
    one, other = (throttle.LoginThrottle(redis.from_url(address)) for _ in range(2))
    one.reset('shared')
    for _ in range(throttle.MAX_FAILURES):
        one.record_failure('shared')
    assert other.is_blocked('shared')
    assert 0 < one.redis.ttl(one._key('shared')) <= throttle.WINDOW_SECONDS
    other.reset('shared')
    assert not one.is_blocked('shared')


@pytest.mark.parametrize('hosted, github_secret, expected', [
    (True, 'secret', {'google': False, 'github': True}),
    (True, '', {'google': False, 'github': False}),
    (False, 'secret', {'google': False, 'github': False}),
])
def test_sign_in_offers_only_configured_providers(client, monkeypatch, hosted, github_secret, expected):
    for name, value in {
        'HOSTED_MODE': hosted, 'GOOGLE_OAUTH_CLIENT_ID': '', 'GOOGLE_OAUTH_CLIENT_SECRET': '',
        'GITHUB_CLIENT_ID': 'id', 'GITHUB_CLIENT_SECRET': github_secret,
    }.items():
        monkeypatch.setattr(f'backend.auth.routes.{name}', value)
    response = client.get('/auth/login/providers')
    assert response.status_code == 200
    assert response.get_json() == expected
