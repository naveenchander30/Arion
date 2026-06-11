import os
from celery import Celery
from backend.app import create_app

def make_celery(app):
    celery_app = Celery(
        app.import_name,
        broker=app.config.get('CELERY_BROKER_URL', 'redis://localhost:6379/0'),
        backend=app.config.get('CELERY_RESULT_BACKEND', 'redis://localhost:6379/0')
    )
    celery_app.conf.update(
        broker_url=app.config.get('CELERY_BROKER_URL', 'redis://localhost:6379/0'),
        result_backend=app.config.get('CELERY_RESULT_BACKEND', 'redis://localhost:6379/0')
    )

    # Force task_always_eager if TESTING mode is set
    if app.config.get('TESTING') or os.getenv('TESTING') == 'true':
        celery_app.conf.task_always_eager = True
        celery_app.conf.task_eager_propagates = True

    class ContextTask(celery_app.Task):
        def __call__(self, *args, **kwargs):
            with app.app_context():
                return self.run(*args, **kwargs)

    celery_app.Task = ContextTask
    return celery_app

# Create Flask application context and bind Celery instance
flask_app = create_app()
celery = make_celery(flask_app)
