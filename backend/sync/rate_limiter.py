import time
import threading
from backend import config

try:
    import redis
    redis_client = redis.from_url(config.REDIS_URL)
    redis_client.ping()
    HAS_REDIS = True
except Exception:
    HAS_REDIS = False


class RateLimiter:
    """Thread-safe and process-safe rate limiter supporting both Redis and In-Memory modes"""
    
    def __init__(self, max_calls: int = 100, period_seconds: int = 60, name: str = 'default'):
        self.max_calls = max_calls
        self.period = period_seconds
        self.name = name
        self.redis_key = f"rate_limit:{name}"
        
        # In-memory fallback fields
        self.calls = []
        self.lock = threading.Lock()
    
    def _wait_if_needed_redis(self):
        """Coordinated sliding window rate limiter using Redis sorted sets"""
        while True:
            now = time.time()
            clear_before = now - self.period
            
            # Start Redis transaction
            pipe = redis_client.pipeline()
            pipe.zremrangebyscore(self.redis_key, 0, clear_before)
            pipe.zcard(self.redis_key)
            _, count = pipe.execute()
            
            if count < self.max_calls:
                redis_client.zadd(self.redis_key, {str(now): now})
                return
            
            # Find the oldest call timestamp in the window
            oldest_calls = redis_client.zrange(self.redis_key, 0, 0, withscores=True)
            if oldest_calls:
                oldest_score = oldest_calls[0][1]
                wait_time = self.period - (now - oldest_score) + 0.1
            else:
                wait_time = 0.1
                
            if wait_time > 0:
                time.sleep(wait_time)

    def _wait_if_needed_memory(self):
        """Thread-safe local in-memory sliding window rate limiter"""
        while True:
            with self.lock:
                now = time.time()
                self.calls = [t for t in self.calls if now - t < self.period]
                
                if len(self.calls) < self.max_calls:
                    self.calls.append(now)
                    return
                
                oldest_call = min(self.calls)
                wait_time = self.period - (now - oldest_call) + 0.1
            
            if wait_time > 0:
                time.sleep(wait_time)
                
    def wait_if_needed(self):
        """Wait if rate limit reached, routing dynamically to Redis or local memory fallback"""
        if HAS_REDIS:
            try:
                self._wait_if_needed_redis()
                return
            except Exception:
                pass
        self._wait_if_needed_memory()
    
    def _register_call_redis(self):
        now = time.time()
        redis_client.zadd(self.redis_key, {str(now): now})

    def _register_call_memory(self):
        with self.lock:
            self.calls.append(time.time())

    def register_call(self):
        """Register a call for rate limiting"""
        if HAS_REDIS:
            try:
                self._register_call_redis()
                return
            except Exception:
                pass
        self._register_call_memory()
