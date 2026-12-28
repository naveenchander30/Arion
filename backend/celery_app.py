"""The Celery application, shared by the web process (which queues) and the worker (which runs).

Creating it does not create a Flask app: the web process already has one, and a second one per
import used to start a second scheduler. The worker builds its Flask app on the first task.
"""
import os

from celery import Celery, Task
from flask import has_app_context

from backend import config

_flask_app = None


class ContextTask(Task):
    """Runs tasks inside a Flask application context, so they can use the database."""

    def __call__(self, *args, **kwargs):
        if has_app_context():
            return self.run(*args, **kwargs)
        global _flask_app
        if _flask_app is None:
            from backend.app import create_app
            _flask_app = create_app()
        with _flask_app.app_context():
            return self.run(*args, **kwargs)


celery = Celery('musync', broker=config.CELERY_BROKER_URL, task_cls=ContextTask, include=['backend.tasks'])
celery.conf.update(
    # Results live in the database (sync_jobs). A result backend would add a second connection
    # that makes every request wait about 20 seconds when Redis is down.
    task_ignore_result=True,
    broker_connection_retry_on_startup=True,
    broker_transport_options={'socket_connect_timeout': 2, 'socket_timeout': 10,
                              # Redis hands a task out again after this long; a big library can take hours.
                              'visibility_timeout': 12 * 3600},
    worker_prefetch_multiplier=1,
    task_always_eager=os.getenv('TESTING') == 'true',
    task_eager_propagates=True,
    beat_schedule={'run-due-schedules': {'task': 'musync.run_due_schedules', 'schedule': 60.0,
                                         'options': {'expires': 55}}},
    beat_schedule_filename=os.getenv('CELERY_BEAT_FILE', '/tmp/musync-beat'),
)
