#!/bin/bash
# Start MuSync: start_prod.sh web | worker | all
#   web     apply migrations, then serve the API and the web app
#   worker  run syncs and start scheduled ones
#   all     both in one container, for hosts that give you only one
set -euo pipefail
cd "$(dirname "$0")/.."

web() {
  # gthread: requests mostly wait for the database or a music service.
  gunicorn 'backend.app:create_app()' --bind "0.0.0.0:${PORT:-5001}" --worker-class gthread \
    --workers "${WEB_WORKERS:-2}" --threads 8 --timeout 60 --access-logfile - --worker-tmp-dir /dev/shm --no-control-socket
}

worker() {
  celery -A backend.celery_app.celery worker --beat --loglevel=info --concurrency="${SYNC_WORKERS:-2}"
}

migrate() {
  # A failure stops the start: running new code on an old schema breaks in stranger ways later.
  flask --app backend.app db upgrade
  flask --app backend.app prepare
}

case "${1:-all}" in
  web) migrate; web ;;
  worker) worker ;;
  all)
    migrate
    trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
    trap 'exit 143' TERM INT
    web & worker &
    wait -n  # if either stops, stop the container so the host restarts it
    exit 1 ;;
  *) echo "usage: $0 web|worker|all" >&2; exit 2 ;;
esac
