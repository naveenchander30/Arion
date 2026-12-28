"""Slow down password guessing: ten wrong passwords for one name block it for a while."""
import hashlib
import logging
import threading
import time

import redis

from backend import config

logger = logging.getLogger(__name__)

MAX_FAILURES = 10
WINDOW_SECONDS = 15 * 60


class LoginThrottle:
    """Counts in Redis, so all web processes agree. Without Redis each process counts for itself."""

    def __init__(self, client=None):
        self.redis = client
        self.memory = {}  # key -> (failures, when the count expires)
        self.lock = threading.Lock()

    @staticmethod
    def _key(username: str) -> str:
        # Hashed: people sometimes type their password into the name field.
        return 'login_failures:' + hashlib.sha256(username.casefold().encode()).hexdigest()

    def is_blocked(self, username: str) -> bool:
        key = self._key(username)
        try:
            return int(self._client().get(key) or 0) >= MAX_FAILURES
        except redis.RedisError:
            with self.lock:
                failures, expires = self.memory.get(key, (0, 0))
                return failures >= MAX_FAILURES and expires > time.time()

    def record_failure(self, username: str):
        key = self._key(username)
        try:
            with self._client().pipeline() as pipe:
                pipe.incr(key)
                pipe.expire(key, WINDOW_SECONDS, nx=True)
                pipe.execute()
        except redis.RedisError as error:
            logger.warning('Counting failed sign-ins per process: Redis is unreachable (%s)', error)
            with self.lock:
                now = time.time()
                self.memory = {k: v for k, v in self.memory.items() if v[1] > now}
                failures, expires = self.memory.get(key, (0, now + WINDOW_SECONDS))
                self.memory[key] = (failures + 1, expires)

    def reset(self, username: str):
        key = self._key(username)
        self.memory.pop(key, None)
        try:
            self._client().delete(key)
        except redis.RedisError:
            pass  # the count expires by itself

    def _client(self):
        if self.redis is None:
            self.redis = redis.from_url(config.REDIS_URL, socket_connect_timeout=2, socket_timeout=2)
        return self.redis


login_throttle = LoginThrottle()
