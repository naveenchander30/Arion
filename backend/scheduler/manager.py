"""Recurring syncs. The schedule lives in the database and nowhere else.

The API edits rows; once a minute Celery beat asks for the rows that are due. No process holds
timers in memory, so restarts lose nothing and extra web processes cannot run a schedule twice.
"""
import logging
import uuid
from datetime import timedelta

from backend.database import ScheduledJob, db
from backend.sync.jobs import QueueUnavailable, SyncAlreadyRunning, start_sync
from backend.utils.time import utcnow

logger = logging.getLogger(__name__)

MIN_INTERVAL_MINUTES = 15
RETRY_WHEN_BUSY = timedelta(minutes=5)


def create(user_id: str, name: str, source: str, target: str, interval_minutes: int) -> ScheduledJob:
    schedule = ScheduledJob(
        user_id=user_id, job_id=f'job_{uuid.uuid4().hex[:12]}', name=name, source_service=source,
        target_service=target, schedule_interval_minutes=interval_minutes, enabled=True,
        next_run=utcnow() + timedelta(minutes=interval_minutes),
    )
    db.session.add(schedule)
    db.session.commit()
    return schedule


def update(schedule: ScheduledJob, enabled: bool = None, interval_minutes: int = None, name: str = None) -> ScheduledJob:
    if name is not None:
        schedule.name = name
    if interval_minutes is not None:
        schedule.schedule_interval_minutes = interval_minutes
    if enabled is not None:
        schedule.enabled = enabled
    if enabled is not None or interval_minutes is not None:
        schedule.next_run = (utcnow() + timedelta(minutes=schedule.schedule_interval_minutes)
                             if schedule.enabled else None)
    db.session.commit()
    return schedule


def run_due() -> int:
    """Start the syncs whose time has come and return how many were started."""
    now, started = utcnow(), 0
    for schedule in ScheduledJob.query.filter(ScheduledJob.enabled.is_(True), ScheduledJob.next_run <= now).all():
        due = schedule.next_run
        following = now + timedelta(minutes=schedule.schedule_interval_minutes)
        # Move the time forward first, and only from the value just read: if another process
        # got here first, this changes no row and the sync is left to it.
        claimed = ScheduledJob.query.filter_by(id=schedule.id, next_run=due, enabled=True).update(
            {'next_run': following}, synchronize_session=False)
        db.session.commit()
        if not claimed:
            continue
        try:
            start_sync(schedule.user_id, schedule.source_service, schedule.target_service, 'scheduled_sync')
            schedule.last_run = now
            started += 1
        except (SyncAlreadyRunning, QueueUnavailable) as error:
            logger.warning('Schedule %s is put off: %s', schedule.id, error)
            schedule.next_run = now + RETRY_WHEN_BUSY
        db.session.commit()
    return started
