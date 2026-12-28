"""The migrations must build exactly what the models describe, on a new and on a used database."""
import os
import uuid

import pytest
import sqlalchemy as sa
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from flask_migrate import downgrade, upgrade

from backend.app import create_app
from backend.database import db


@pytest.fixture(params=['sqlite', 'postgres'])
def empty_app(request, tmp_path, monkeypatch):
    if request.param == 'sqlite':
        address = f'sqlite:///{tmp_path}/migrated.db'
        drop = None
    else:
        server = os.getenv('TEST_POSTGRES_URL')
        if not server:
            pytest.skip('TEST_POSTGRES_URL is not set')
        name = f'test_{uuid.uuid4().hex}'
        admin = sa.create_engine(server, isolation_level='AUTOCOMMIT')
        with admin.connect() as connection:
            connection.execute(sa.text(f'CREATE DATABASE {name}'))
        address = server.rsplit('/', 1)[0] + f'/{name}'
        drop = name
    monkeypatch.setenv('DATABASE_URL', address)
    monkeypatch.setenv('TESTING', 'false')  # do not create the tables behind the migrations' back
    app = create_app()
    with app.app_context():
        yield app
        db.session.remove()
        db.engine.dispose()
    if drop:
        with admin.connect() as connection:
            connection.execute(sa.text(f'DROP DATABASE {drop}'))


def test_migrations_match_the_models(empty_app):
    upgrade()
    with db.engine.connect() as connection:
        differences = compare_metadata(MigrationContext.configure(connection), db.metadata)
    assert differences == []


def test_an_existing_database_survives(empty_app):
    upgrade(revision='c39748fd8864')
    with db.engine.begin() as connection:
        connection.execute(sa.text("INSERT INTO users (id, username) VALUES ('u', 'u')"))
        for number, status in enumerate(['running', 'pending', 'success']):
            connection.execute(sa.text(
                "INSERT INTO sync_jobs (id, user_id, job_type, source_service, target_service, status) "
                f"VALUES ('{number}', 'u', 'sync', 'spotify', 'ytmusic', '{status}')"))
    upgrade()
    with db.engine.connect() as connection:
        rows = connection.execute(sa.text('SELECT status FROM sync_jobs ORDER BY id')).scalars().all()
    assert rows == ['failed', 'failed', 'success']
    downgrade(revision='c39748fd8864')
    with db.engine.connect() as connection:
        assert connection.execute(sa.text('SELECT count(*) FROM sync_jobs')).scalar() == 3
