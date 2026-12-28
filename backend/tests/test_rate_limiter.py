import os
import threading
import time
import uuid

import pytest
import redis

from backend.sync.rate_limiter import RateLimiter


@pytest.fixture(params=['memory', 'redis'])
def make_limiter(request):
    if request.param == 'memory':
        return lambda calls, period: RateLimiter(calls, period)
    address = os.getenv('TEST_REDIS_URL')
    if not address:
        pytest.skip('TEST_REDIS_URL is not set')
    name = uuid.uuid4().hex
    # A new client each time: what they share is Redis, like two worker processes.
    return lambda calls, period: RateLimiter(calls, period, name=name, client=redis.from_url(address))


def test_lets_calls_through_up_to_the_limit_then_waits(make_limiter):
    limiter = make_limiter(5, 1)
    start = time.time()
    for _ in range(5):
        limiter.wait_if_needed()
    assert time.time() - start < 0.5
    limiter.wait_if_needed()
    assert time.time() - start >= 0.95


def test_threads_never_exceed_the_limit(make_limiter):
    limiter, times = make_limiter(20, 1), []

    def work():
        for _ in range(5):
            limiter.wait_if_needed()
            times.append(time.time())
    threads = [threading.Thread(target=work) for _ in range(8)]
    [t.start() for t in threads], [t.join() for t in threads]
    times.sort()
    assert len(times) == 40
    assert times[20] - times[0] >= 0.9


def test_two_workers_share_one_limit():
    address = os.getenv('TEST_REDIS_URL')
    if not address:
        pytest.skip('TEST_REDIS_URL is not set')
    name = uuid.uuid4().hex
    first, second = (RateLimiter(2, 1, name, redis.from_url(address)) for _ in range(2))
    start = time.time()
    first.wait_if_needed(), second.wait_if_needed(), first.wait_if_needed()
    assert time.time() - start >= 0.95


def test_carries_on_without_redis():
    limiter = RateLimiter.shared(5, 'test')
    limiter.wait_if_needed()
    assert limiter.redis is None and len(limiter.calls) == 1
