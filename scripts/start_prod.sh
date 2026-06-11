#!/bin/sh
# Exit immediately if a command exits with a non-zero status
set -e

# 1. Run database migrations
echo "==> Running database migrations via Alembic..."
if [ -n "$DATABASE_URL" ]; then
  # Alembic requires backend to be in Python path
  export PYTHONPATH=$PYTHONPATH:.
  alembic upgrade head || echo "==> Alembic migration failed or skipped. Continuing..."
else
  echo "==> DATABASE_URL is not set. Skipping migrations."
fi

# 2. Start Celery worker in the background
echo "==> Starting Celery background worker..."
celery -A backend.celery_app.celery worker --loglevel=info --concurrency=2 &

# 3. Start Flask web server in the foreground
echo "==> Starting Flask API Server..."
exec python -m backend.app
