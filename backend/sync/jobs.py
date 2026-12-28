"""The life of a sync job: start, run, cancel, and clean up after a worker that died."""
import logging
from datetime import timedelta

from sqlalchemy.exc import IntegrityError

from backend.database import Credential, SyncJob, db
from backend.sync.errors import ProviderAuthError
from backend.utils.time import utcnow

logger = logging.getLogger(__name__)

SERVICES = ('spotify', 'ytmusic')
ACTIVE = ('pending', 'running')
# The longest silence a healthy worker can cause is a few back-to-back waits for a rate limit.
SILENT_AFTER = timedelta(minutes=10)
UNCLAIMED_AFTER = timedelta(minutes=30)


class SyncAlreadyRunning(Exception):
    pass


class QueueUnavailable(Exception):
    pass


def start_sync(user_id: str, source: str, target: str, job_type: str = 'sync', dry_run: bool = False) -> SyncJob:
    """Record a sync and hand it to the worker. A sync that cannot be queued is closed, not left waiting."""
    close_dead_jobs(user_id)
    job = SyncJob(user_id=user_id, job_type=job_type, source_service=source, target_service=target,
                  status='pending', dry_run=dry_run, started_at=utcnow())
    db.session.add(job)
    try:
        db.session.commit()
    except IntegrityError as error:
        db.session.rollback()
        if active_job(user_id) is None:
            raise  # some other constraint, such as an unknown user
        raise SyncAlreadyRunning('A sync is already running. Wait for it to finish or cancel it first.') from error

    from backend.tasks import run_sync_task
    try:
        run_sync_task.apply_async(args=[job.id], retry=False)
    except Exception as error:
        logger.error('Could not queue sync %s: %s', job.id, error)
        close(job, 'failed', 'The background worker queue could not be reached, so this sync never started.')
        raise QueueUnavailable("The background worker queue can't be reached. Check that Redis is running, then try again.") from error
    return job


def active_job(user_id: str) -> SyncJob | None:
    return SyncJob.query.filter(SyncJob.user_id == user_id, SyncJob.status.in_(ACTIVE)).first()


def close(job: SyncJob, status: str, error: str = None):
    job.status, job.error_message, job.completed_at = status, error, utcnow()
    db.session.commit()


def looks_dead(job: SyncJob, silence: timedelta = SILENT_AFTER) -> bool:
    if job.status == 'running':
        return (job.heartbeat_at or job.started_at) < utcnow() - silence
    return job.status == 'pending' and job.started_at < utcnow() - UNCLAIMED_AFTER


def close_dead_jobs(user_id: str = None):
    """A worker that was killed cannot report it, so silence is taken as the end of the sync."""
    query = SyncJob.query.filter(SyncJob.status.in_(ACTIVE))
    if user_id:
        query = query.filter(SyncJob.user_id == user_id)
    for job in query.all():
        if looks_dead(job):
            close(job, 'failed', 'The background worker stopped. Start the sync again; it continues where this one ended.')


def cancel(job: SyncJob) -> SyncJob:
    """Stop a sync. A running worker stops at its next track; what it already added stays."""
    if job.status == 'pending' or (job.status == 'running' and looks_dead(job, timedelta(minutes=2))):
        close(job, 'cancelled')
    elif job.status == 'running':
        job.cancel_requested = True
        db.session.commit()
    return job


def make_client(service: str, user_id: str):
    from backend.sync.spotify_client import SpotifyClient
    from backend.sync.ytmusic_client import YTMusicClient
    return {'spotify': SpotifyClient, 'ytmusic': YTMusicClient}[service](user_id)


def run_job(job_id: str):
    """Do the work. Called by the worker."""
    # Claim it in one statement: a job cancelled while it waited, or delivered twice, is not run.
    claimed = SyncJob.query.filter_by(id=job_id, status='pending').update(
        {'status': 'running', 'heartbeat_at': utcnow()}, synchronize_session=False)
    db.session.commit()
    if not claimed:
        logger.info('Sync %s is no longer waiting; nothing to do', job_id)
        return

    from backend.sync.orchestrator import SyncOrchestrator
    job = db.session.get(SyncJob, job_id)
    source = make_client(job.source_service, job.user_id)
    target = make_client(job.target_service, job.user_id)
    try:
        SyncOrchestrator(job, source, target).run()
    except ProviderAuthError as error:
        mark_for_reconnect(job.user_id, error.service)


def mark_for_reconnect(user_id: str, service: str):
    credential = Credential.query.filter_by(user_id=user_id, service=service).first()
    if credential:
        credential.needs_reconnect = True
        db.session.commit()
