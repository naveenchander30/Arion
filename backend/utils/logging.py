import logging
from logging.handlers import RotatingFileHandler

from backend.config import LOG_DIR, LOG_LEVEL

_configured = False


def setup_logging():
    """Log to the console and to logs/musync.log, once per process."""
    global _configured
    if _configured:
        return
    _configured = True
    formatter = logging.Formatter('%(asctime)s %(levelname)s %(name)s: %(message)s')
    handlers = [logging.StreamHandler()]
    try:
        LOG_DIR.mkdir(exist_ok=True)
        handlers.append(RotatingFileHandler(LOG_DIR / 'musync.log', maxBytes=10 * 1024 * 1024, backupCount=5))
    except OSError:
        pass  # a read-only container still logs to the console
    root = logging.getLogger()
    root.setLevel(LOG_LEVEL)
    for handler in handlers:
        handler.setFormatter(formatter)
        root.addHandler(handler)
