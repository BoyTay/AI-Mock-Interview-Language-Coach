import threading

import pytest

from app.core.ai_errors import UserRateLimited
from app.services.ai_rate_limit import AiRateLimiter


class Clock:
    def __init__(self):
        self.t = 5000.0

    def __call__(self):
        return self.t


def test_sixth_call_in_a_minute_is_refused():
    clock = Clock()
    limiter = AiRateLimiter(per_minute=5, per_day=50, clock=clock)
    for _ in range(5):
        limiter.charge(1)
        clock.t += 2

    with pytest.raises(UserRateLimited) as exc:
        limiter.charge(1)

    assert exc.value.window == "minute" and exc.value.code == "RATE_LIMITED"
    assert exc.value.limit == 5
    assert exc.value.body_extra == {"limit": 5}
    assert exc.value.retry_after == 50  # the first charge, 10 s ago, leaves the window in 50 s


def test_minute_window_slides():
    clock = Clock()
    limiter = AiRateLimiter(per_minute=1, per_day=0, clock=clock)
    limiter.charge(1)
    clock.t += 60.01

    limiter.charge(1)


def test_day_limit():
    clock = Clock()
    limiter = AiRateLimiter(per_minute=0, per_day=3, clock=clock)
    for _ in range(3):
        limiter.charge(1)

    with pytest.raises(UserRateLimited) as exc:
        limiter.charge(1)

    assert exc.value.window == "day" and exc.value.code == "DAILY_LIMIT_REACHED"
    assert exc.value.retry_after == 86400


def test_refused_charge_is_not_recorded_in_the_other_window():
    clock = Clock()
    limiter = AiRateLimiter(per_minute=1, per_day=2, clock=clock)
    limiter.charge(1)
    for _ in range(3):
        with pytest.raises(UserRateLimited):
            limiter.charge(1)
    clock.t += 61

    limiter.charge(1)  # the day window still has room: the refused charges were not counted


def test_zero_disables():
    limiter = AiRateLimiter(per_minute=0, per_day=0, clock=Clock())
    for _ in range(100):
        limiter.charge(1)


def test_refund_frees_slot():
    limiter = AiRateLimiter(per_minute=1, per_day=0, clock=Clock())
    charge = limiter.charge(1)
    limiter.refund(charge)

    limiter.charge(1)


def test_users_are_separate():
    limiter = AiRateLimiter(per_minute=2, per_day=0, clock=Clock())
    for user in (1, 2):
        limiter.charge(user)
        limiter.charge(user)


def test_concurrent_charges_respect_limit():
    limiter = AiRateLimiter(per_minute=5, per_day=0)
    accepted = []
    barrier = threading.Barrier(20)

    def worker():
        barrier.wait()
        try:
            limiter.charge(1)
            accepted.append(1)
        except UserRateLimited:
            pass

    threads = [threading.Thread(target=worker) for _ in range(20)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert len(accepted) == 5
