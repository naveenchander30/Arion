import os

# Settings are read when backend.config is imported, so they have to be in place before that.
os.environ.update({
    'TESTING': 'true',
    'HOSTED_MODE': 'false',
    'SECRET_KEY': 'test-secret-key-of-a-sensible-length',
    'MASTER_PASSWORD': 'test_password',
    'SPOTIFY_CLIENT_ID': 'test_client_id',
    'SPOTIFY_CLIENT_SECRET': 'test_client_secret',
    'GOOGLE_OAUTH_CLIENT_ID': 'test_google_id',
    'GOOGLE_OAUTH_CLIENT_SECRET': 'test_google_secret',
    'AUTH_BASE_URL': '',
    'FRONTEND_URL': '',
    'CORS_ORIGINS': 'http://localhost:3000',
    # Nothing listens here. A test that reaches for Redis finds out at once.
    'REDIS_URL': 'redis://127.0.0.1:1/0',
    'CELERY_BROKER_URL': 'redis://127.0.0.1:1/0',
})

import pytest  # noqa: E402

from backend.app import create_app  # noqa: E402
from backend.auth.token_manager import TokenManager  # noqa: E402
from backend.database import User, db  # noqa: E402
from backend.sync import jobs  # noqa: E402
from backend.tests.fakes import FakeService  # noqa: E402


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """No test may talk to the internet."""
    def refuse(self, request, **kwargs):
        raise AssertionError(f'A test tried to contact {request.url}')
    monkeypatch.setattr('requests.adapters.HTTPAdapter.send', refuse)
    TokenManager._access_tokens.clear()


@pytest.fixture
def app(tmp_path, monkeypatch):
    """A Flask app on its own empty SQLite database"""
    monkeypatch.setenv('DATABASE_URL', f'sqlite:///{tmp_path}/test.db')
    app = create_app()
    with app.app_context():
        db.create_all()
        yield app
        db.session.remove()
        db.engine.dispose()


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def user(app):
    """The single user of a self-hosted server"""
    user = User(id='default_user', username='default')
    db.session.add(user)
    db.session.commit()
    return user


@pytest.fixture
def services(user, monkeypatch):
    """Both services connected, each backed by an in-memory library"""
    fakes = {name: FakeService(name) for name in ('spotify', 'ytmusic')}
    TokenManager.save_credential(user.id, 'spotify', refresh_token='refresh')
    TokenManager.save_ytmusic_headers(user.id, {'cookie': 'x'}, 'Sample Listener')
    monkeypatch.setattr(jobs, 'make_client', lambda service, user_id: fakes[service])
    monkeypatch.setattr('backend.sync.reviews.make_client', lambda service, user_id: fakes[service])
    return fakes
