import logging
from backend.celery_app import celery
from backend.sync.orchestrator import SyncOrchestrator
from backend.database import db
from backend.database.models import SyncJob

logger = logging.getLogger(__name__)

@celery.task(name='backend.tasks.sync_spotify_to_ytmusic')
def sync_spotify_to_ytmusic_task(user_id: str, job_id: str):
    """Celery task to run Spotify → YouTube Music playlist sync"""
    logger.info(f"Starting Spotify to YTMusic sync task for user={user_id}, job={job_id}")
    try:
        orchestrator = SyncOrchestrator(user_id)
        orchestrator.sync_spotify_to_ytmusic(job_id=job_id)
        logger.info(f"Finished Spotify to YTMusic sync task for job={job_id}")
    except Exception as e:
        logger.error(f"Spotify to YTMusic sync task failed for job={job_id}: {e}", exc_info=True)
        # Fallback update if orchestrator crashed out-of-context
        try:
            job = SyncJob.query.get(job_id)
            if job and job.status not in ['completed', 'failed']:
                job.status = 'failed'
                job.error_message = str(e)
                db.session.commit()
        except Exception as db_err:
            logger.error(f"Failed to save job failure state to database: {db_err}")

@celery.task(name='backend.tasks.sync_ytmusic_to_spotify')
def sync_ytmusic_to_spotify_task(user_id: str, job_id: str):
    """Celery task to run YouTube Music → Spotify playlist sync"""
    logger.info(f"Starting YTMusic to Spotify sync task for user={user_id}, job={job_id}")
    try:
        orchestrator = SyncOrchestrator(user_id)
        orchestrator.sync_ytmusic_to_spotify(job_id=job_id)
        logger.info(f"Finished YTMusic to Spotify sync task for job={job_id}")
    except Exception as e:
        logger.error(f"YTMusic to Spotify sync task failed for job={job_id}: {e}", exc_info=True)
        # Fallback update if orchestrator crashed out-of-context
        try:
            job = SyncJob.query.get(job_id)
            if job and job.status not in ['completed', 'failed']:
                job.status = 'failed'
                job.error_message = str(e)
                db.session.commit()
        except Exception as db_err:
            logger.error(f"Failed to save job failure state to database: {db_err}")
