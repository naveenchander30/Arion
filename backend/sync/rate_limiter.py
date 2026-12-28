import logging
import threading
import time
import uuid

import redis

from backend import config

logger = logging.getLogger(__name__)

# Checking and counting must be one step, or two workers can both take the last free place.
# Returns 0 when the call may go ahead, otherwise how many milliseconds to wait.
TAKE_PLACE = """
local now, period = tonumber(ARGV[1]), tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, now - period)
if redis.call('ZCARD', KEYS[1]) < tonumber(ARGV[3]) then
  redis.call('ZADD', KEYS[1], now, ARGV[4])
  redis.call('PEXPIRE', KEYS[1], period)
  return 0
end
return period - (now - tonumber(redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')[2]))
"""


class RateLimiter:
    """At most `max_calls` in any `period_seconds`, shared by all workers through Redis.

    Without Redis it counts within this process only.
    """

    def __init__(self, max_calls: int = 100, period_seconds: int = 60, name: str = 'default', client=None):
        self.max_calls = max_calls
        self.period = period_seconds
        self.redis_key = f"rate_limit:{name}"
        self.redis = client
        self.calls = []
        self.lock = threading.Lock()

    @classmethod
    def shared(cls, max_calls: int, name: str):
        client = redis.from_url(config.REDIS_URL, socket_connect_timeout=2, socket_timeout=5)
        return cls(max_calls=max_calls, period_seconds=60, name=name, client=client)

    def wait_if_needed(self):
        """Return when a call may be made, and count it"""
        while True:
            wait = self._try_redis() if self.redis else self._try_memory()
            if wait <= 0:
                return
            time.sleep(wait + 0.05)

    def _try_redis(self) -> float:
        try:
            wait = self.redis.eval(TAKE_PLACE, 1, self.redis_key, int(time.time() * 1000),
                                   self.period * 1000, self.max_calls, uuid.uuid4().hex)
            return int(wait) / 1000
        except redis.RedisError as error:
            logger.warning('Rate limits are now per process: Redis is unreachable (%s)', error)
            self.redis = None
            return self._try_memory()

    def _try_memory(self) -> float:
        with self.lock:
            now = time.time()
            self.calls = [t for t in self.calls if now - t < self.period]
            if len(self.calls) < self.max_calls:
                self.calls.append(now)
                return 0
            return self.period - (now - self.calls[0])

