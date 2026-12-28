from datetime import timedelta

import pytest

from backend.database import ScheduledJob, SyncJob, db
from backend.scheduler import manager
from backend.sync import jobs
from backend.tasks import run_due_schedules_task, run_sync_task
from backend.utils.time import utcnow


@pytest.fixture
def schedule(services):
    return manager.create('default_user', 'Nightly', 'spotify', 'ytmusic', 60)


def make_due(schedule):
    schedule.next_run = utcnow() - timedelta(minutes=1)
    db.session.commit()


def test_nothing_runs_early(schedule):
    assert manager.run_due() == 0
    assert SyncJob.query.count() == 0


def test_a_due_schedule_runs_a_real_sync_through_the_beat_task(schedule, services):
    services['ytmusic'].song('Tin Roof')
    services['spotify'].playlist('Evening', services['spotify'].song('Tin Roof'))
    make_due(schedule)
    run_due_schedules_task.apply()
    job = SyncJob.query.one()
    assert (job.job_type, job.status, job.added_tracks) == ('scheduled_sync', 'success', 1)
    assert schedule.last_run is not None
    assert timedelta(minutes=58) < schedule.next_run - utcnow() <= timedelta(minutes=60)


def test_a_long_outage_causes_one_run_not_a_backlog(schedule):
    schedule.next_run = utcnow() - timedelta(days=3)
    db.session.commit()
    assert manager.run_due() == 1
    assert manager.run_due() == 0


def test_paused_schedules_do_not_run(schedule):
    manager.update(schedule, enabled=False)
    assert schedule.next_run is None
    assert manager.run_due() == 0
    manager.update(schedule, enabled=True)
    assert schedule.next_run > utcnow()


def test_waits_when_another_sync_is_running(schedule, monkeypatch):
    monkeypatch.setattr(run_sync_task, 'apply_async', lambda **options: None)
    jobs.start_sync('default_user', 'spotify', 'ytmusic')
    make_due(schedule)
    assert manager.run_due() == 0
    assert SyncJob.query.count() == 1
    assert schedule.next_run - utcnow() <= manager.RETRY_WHEN_BUSY


def test_two_processes_start_it_once(schedule, monkeypatch):
    """The second process reads the same due row, but the first has already moved it forward."""
    make_due(schedule)
    started = []

    def start(*args):
        started.append(args)
        if len(started) == 1:
            ScheduledJob.query.update({'next_run': utcnow() + timedelta(minutes=60)})
            assert manager.run_due() == 0
    monkeypatch.setattr(manager, 'start_sync', start)
    assert manager.run_due() == 1
    assert len(started) == 1


def test_changing_the_interval_moves_the_next_run(schedule):
    manager.update(schedule, interval_minutes=1440, name='Daily')
    assert schedule.name == 'Daily'
    assert schedule.next_run > utcnow() + timedelta(hours=23)
