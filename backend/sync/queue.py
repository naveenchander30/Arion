import redis

from backend import config


def queue_ready() -> bool:
    try:
        return bool(redis.from_url(config.CELERY_BROKER_URL, socket_connect_timeout=2, socket_timeout=2).ping())
    except redis.RedisError:
        return False
