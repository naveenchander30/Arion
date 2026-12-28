from backend.celery_app import celery


@celery.task(name='musync.run_sync', ignore_result=True)
def run_sync_task(job_id: str):
    """Run one sync that the API or the scheduler recorded."""
    from backend.sync.jobs import run_job
    run_job(job_id)


@celery.task(name='musync.run_due_schedules', ignore_result=True)
def run_due_schedules_task():
    """Start every schedule whose time has come. Celery beat calls this once a minute."""
    from backend.scheduler.manager import run_due
    from backend.sync.jobs import close_dead_jobs
    close_dead_jobs()
    run_due()
