import pytest

from backend.auth.token_manager import TokenManager
from backend.database import FailedTrack, ScheduledJob, SyncJob, TrackLink, db
from backend.sync.errors import ProviderAuthError, ProviderError
from backend.tasks import run_sync_task


def start(client, direction='spotify-to-ytmusic', **body):
    return client.post(f'/api/sync/{direction}', json=body)


class TestHealth:
    def test_health_checks_nothing_else(self, client):
        assert client.get('/api/health').get_json() == {'status': 'ok', 'service': 'MuSync 2.0'}

    def test_ready_reports_a_missing_queue(self, client):
        response = client.get('/api/ready')
        assert response.status_code == 503
        assert response.get_json() == {'ready': False, 'checks': {'database': True, 'queue': False}}


class TestErrors:
    def test_unknown_api_addresses_answer_json(self, client):
        response = client.get('/api/nothing-here')
        assert response.status_code == 404 and 'error' in response.get_json()

    def test_an_unexpected_error_hides_its_details(self, app, client, monkeypatch, user):
        app.config['PROPAGATE_EXCEPTIONS'] = False
        monkeypatch.setattr(TokenManager, 'get_credential', lambda *a: 1 / 0)
        response = client.get('/api/auth/status')
        assert response.status_code == 500 and 'division' not in response.get_json()['error']

    def test_a_body_that_is_not_json_is_a_client_error(self, client, services):
        assert client.post('/api/scheduler/create', data='nonsense').status_code == 400


class TestConnections:
    def test_nothing_is_connected_at_first(self, client, user):
        status = client.get('/api/auth/status').get_json()
        assert (status['spotify'], status['ytmusic'], status['ytmusic_allowed']) == (False, False, True)

    def test_spotify_stays_connected_after_its_hourly_token_expires(self, client, services):
        TokenManager._access_tokens.clear()
        assert client.get('/api/auth/status').get_json()['spotify'] is True

    def test_connect_and_disconnect_ytmusic(self, client, user, monkeypatch):
        monkeypatch.setattr('backend.api.routes.YTMusicClient.check_session', lambda self: 'Sample Listener')
        response = client.post('/api/connections/ytmusic', json={'headers': 'cookie: __Secure-3PAPISID=abc; SID=secret'})
        assert response.get_json() == {'connected': True, 'account_name': 'Sample Listener'}
        status = client.get('/api/auth/status').get_json()
        assert status['ytmusic'] is True and status['accounts']['ytmusic'] == 'Sample Listener'
        stored = TokenManager.get_credential('default_user', 'ytmusic').refresh_token_encrypted
        assert 'secret' not in stored

        assert client.delete('/api/connections/ytmusic').status_code == 200
        assert client.get('/api/auth/status').get_json()['ytmusic'] is False
        assert TokenManager.get_credential('default_user', 'ytmusic') is None

    @pytest.mark.parametrize('pasted', ['', 'cookie: SID=only', 'hello'])
    def test_an_unusable_paste_is_explained(self, client, user, pasted):
        response = client.post('/api/connections/ytmusic', json={'headers': pasted})
        assert response.status_code == 400 and response.get_json()['error']

    def test_a_rejected_sign_in_is_not_saved(self, client, user, monkeypatch):
        def reject(self):
            raise ProviderAuthError('expired', 'ytmusic')
        monkeypatch.setattr('backend.api.routes.YTMusicClient.check_session', reject)
        response = client.post('/api/connections/ytmusic', json={'headers': 'cookie: __Secure-3PAPISID=abc'})
        assert response.status_code == 400
        assert TokenManager.get_credential('default_user', 'ytmusic') is None

    def test_an_old_google_sign_in_does_not_count(self, client, user):
        TokenManager.save_credential('default_user', 'ytmusic', refresh_token='old', scope='https://googleapis')
        assert client.get('/api/auth/status').get_json()['ytmusic'] is False


class TestSync:
    def test_a_sync_from_start_to_finish(self, client, services):
        services['ytmusic'].song('Tin Roof')
        services['spotify'].playlist('Evening', services['spotify'].song('Tin Roof'))
        job_id = start(client).get_json()['job_id']
        job = client.get(f'/api/jobs/{job_id}').get_json()
        assert (job['status'], job['added_tracks'], job['total_tracks']) == ('success', 1, 1)
        listed, = client.get('/api/jobs/user/default_user').get_json()
        assert listed['id'] == job_id and listed['dry_run'] is False

    def test_a_preview(self, client, services):
        services['ytmusic'].song('Tin Roof')
        services['spotify'].playlist('Evening', services['spotify'].song('Tin Roof'))
        job = client.get(f"/api/jobs/{start(client, dry_run=True).get_json()['job_id']}").get_json()
        assert job['dry_run'] is True and job['preview'][0]['to_add'] == 1
        assert services['ytmusic'].playlists == {}

    def test_needs_both_services(self, client, user):
        response = start(client)
        assert response.status_code == 409 and response.get_json()['error'] == 'Connect Spotify first.'

    def test_a_queue_that_is_down_answers_503(self, client, services, monkeypatch):
        def down(**options):
            raise ConnectionError
        monkeypatch.setattr(run_sync_task, 'apply_async', down)
        response = start(client)
        assert response.status_code == 503 and 'Redis' in response.get_json()['error']

    def test_a_second_start_and_disconnect_wait_for_the_first(self, client, services, monkeypatch):
        monkeypatch.setattr(run_sync_task, 'apply_async', lambda **options: None)
        job_id = start(client).get_json()['job_id']
        assert start(client).status_code == 409
        assert client.delete('/api/connections/spotify').status_code == 409
        assert client.post(f'/api/jobs/{job_id}/cancel').get_json()['status'] == 'cancelled'
        assert client.post(f'/api/jobs/{job_id}/cancel').status_code == 409
        assert start(client).status_code == 200


class TestReview:
    @pytest.fixture
    def item(self, client, services):
        services['ytmusic'].song('Gravel (Live)')
        services['spotify'].playlist('Evening', services['spotify'].song('Gravel'))
        self.job_id = start(client).get_json()['job_id']
        found, = client.get(f'/api/sync/review/{self.job_id}').get_json()
        return found

    def test_the_chosen_version_is_added_and_remembered(self, client, services, item):
        choice = item['candidates'][0]['videoId']
        assert client.post(f"/api/sync/resolve/{item['id']}", json={'videoId': choice}).status_code == 200
        assert services['ytmusic'].names_in('Evening') == ['Gravel (Live)']
        assert client.get(f'/api/sync/review/{self.job_id}').get_json() == []
        again = client.get(f"/api/jobs/{start(client).get_json()['job_id']}").get_json()
        assert (again['added_tracks'], again['already_there'], again['failed_tracks']) == (0, 1, 0)

    def test_a_dismissed_track_stays_out_for_good(self, client, services, item):
        assert client.post(f"/api/sync/dismiss/{item['id']}").status_code == 200
        assert TrackLink.query.one().origin == TrackLink.IGNORED
        again = client.get(f"/api/jobs/{start(client).get_json()['job_id']}").get_json()
        assert (again['added_tracks'], again['failed_tracks']) == (0, 0)

    def test_answering_twice_is_refused(self, client, item):
        client.post(f"/api/sync/dismiss/{item['id']}")
        assert client.post(f"/api/sync/dismiss/{item['id']}").status_code == 400
        assert client.post(f"/api/sync/resolve/{item['id']}", json={'videoId': 'video000001'}).status_code == 400

    @pytest.mark.parametrize('body', [{}, {'uri': 'spotify:track:1'}, {'videoId': '../../etc'}, {'videoId': 5}])
    def test_a_wrong_id_is_refused(self, client, item, body):
        assert client.post(f"/api/sync/resolve/{item['id']}", json=body).status_code == 400

    def test_a_failed_write_keeps_the_question_open(self, client, services, item):
        services['ytmusic'].refuses.add(item['candidates'][0]['videoId'])
        response = client.post(f"/api/sync/resolve/{item['id']}", json={'videoId': item['candidates'][0]['videoId']})
        assert response.status_code == 502
        assert db.session.get(FailedTrack, item['id']).resolved is False
        services['ytmusic'].refuses.clear()
        assert client.post(f"/api/sync/resolve/{item['id']}", json={'videoId': item['candidates'][0]['videoId']}).status_code == 200
        assert len(services['ytmusic'].playlists) == 1


class TestSchedules:
    BODY = {'name': 'Nightly', 'source_service': 'spotify', 'target_service': 'ytmusic', 'interval_minutes': 60}

    def test_create_rename_pause_delete(self, client, user):
        schedule_id = client.post('/api/scheduler/create', json=self.BODY).get_json()['job_id']
        path = f'/api/scheduler/jobs/{schedule_id}'
        changed = client.put(path, json={'name': ' Daily ', 'enabled': False, 'interval_minutes': 1440}).get_json()
        assert (changed['name'], changed['enabled'], changed['interval_minutes']) == ('Daily', False, 1440)
        assert len(client.get('/api/scheduler/jobs/default_user').get_json()) == 1
        assert client.delete(path).status_code == 200
        assert ScheduledJob.query.count() == 0
        assert client.delete(path).status_code == 404

    @pytest.mark.parametrize('change', [
        {'name': ''}, {'source_service': 'ytmusic'}, {'target_service': 'napster'}, {'interval_minutes': 1},
        {'interval_minutes': 'often'}, {'interval_minutes': True}, {'interval_minutes': 10 ** 12},
    ])
    def test_bad_input_is_refused(self, client, user, change):
        assert client.post('/api/scheduler/create', json={**self.BODY, **change}).status_code == 400
        assert ScheduledJob.query.count() == 0


class TestSpotifyAppSettings:
    def test_save_and_remove(self, client, user):
        client.post('/api/settings/spotify', json={'spotify_client_id': ' my_id ', 'spotify_client_secret': 'my_secret'})
        saved = client.get('/api/settings/spotify').get_json()
        assert saved['spotify_client_id'] == 'my_id' and saved['has_spotify_client_secret'] is True
        assert saved['redirect_uri'].endswith('/auth/spotify/callback')
        assert 'my_secret' not in str(saved)
        client.post('/api/settings/spotify', json={})
        assert client.get('/api/settings/spotify').get_json()['spotify_client_id'] is None
