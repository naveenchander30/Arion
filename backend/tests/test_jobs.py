from datetime import timedelta

import pytest

from backend.database import SyncJob, db
from backend.sync import jobs
from backend.tasks import run_sync_task
from backend.utils.time import utcnow


@pytest.fixture
def queued(monkeypatch):
    """Record what is queued without running it, as when the worker is busy"""
    calls = []
    monkeypatch.setattr(run_sync_task, 'apply_async', lambda args, **options: calls.append(args[0]))
    return calls


def test_only_one_sync_at_a_time(services, queued):
    jobs.start_sync('default_user', 'spotify', 'ytmusic')
    with pytest.raises(jobs.SyncAlreadyRunning):
        jobs.start_sync('default_user', 'ytmusic', 'spotify')
    assert SyncJob.query.count() == len(queued) == 1


def test_a_queue_that_is_down_closes_the_job(services, monkeypatch):
    def down(**options):
        raise ConnectionError('refused')
    monkeypatch.setattr(run_sync_task, 'apply_async', down)
    with pytest.raises(jobs.QueueUnavailable):
        jobs.start_sync('default_user', 'spotify', 'ytmusic')
    assert SyncJob.query.one().status == 'failed'


def test_a_dead_worker_does_not_block_the_next_sync(services, queued):
    dead = jobs.start_sync('default_user', 'spotify', 'ytmusic')
    dead.status, dead.heartbeat_at = 'running', utcnow() - timedelta(minutes=11)
    db.session.commit()
    jobs.start_sync('default_user', 'spotify', 'ytmusic')
    assert dead.status == 'failed' and 'worker stopped' in dead.error_message


def test_a_quiet_but_living_worker_is_left_alone(services, queued):
    job = jobs.start_sync('default_user', 'spotify', 'ytmusic')
    job.status, job.heartbeat_at = 'running', utcnow() - timedelta(minutes=5)
    db.session.commit()
    jobs.close_dead_jobs()
    assert job.status == 'running'


def test_cancelling_a_waiting_job_ends_it_and_the_worker_skips_it(services, queued):
    services['spotify'].playlist('Evening', services['spotify'].song('Tin Roof'))
    job = jobs.start_sync('default_user', 'spotify', 'ytmusic')
    jobs.cancel(job)
    jobs.run_job(job.id)
    assert job.status == 'cancelled' and services['ytmusic'].searches == []


def test_cancelling_a_running_job_asks_the_worker_to_stop(services, queued):
    job = jobs.start_sync('default_user', 'spotify', 'ytmusic')
    job.status, job.heartbeat_at = 'running', utcnow()
    db.session.commit()
    jobs.cancel(job)
    assert (job.status, job.cancel_requested) == ('running', True)


def test_a_job_delivered_twice_runs_once(services, queued):
    spotify, ytmusic = services['spotify'], services['ytmusic']
    ytmusic.song('Tin Roof')
    spotify.playlist('Evening', spotify.song('Tin Roof'))
    job = jobs.start_sync('default_user', 'spotify', 'ytmusic')
    jobs.run_job(job.id)
    jobs.run_job(job.id)
    db.session.refresh(job)
    assert (job.total_tracks, job.added_tracks) == (1, 1)
