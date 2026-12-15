"""Wrong passwords slowed down: after `MAX_FAILURES` for one name from one address within
`WINDOW_SECONDS`, sign-in is refused until the oldest of them is that old. A right password
clears the count.

Kept in memory, in the one server process: a restart forgets it, which only gives a guesser
another few tries, and a single-process app needs nothing more.
"""

from __future__ import annotations

import time
from collections import deque
from threading import Lock

MAX_FAILURES = 10
WINDOW_SECONDS = 15 * 60

_failures: dict[tuple[str, str], deque[float]] = {}
_lock = Lock()


def _key(username: str, address: str) -> tuple[str, str]:
    return username.strip().casefold(), address


def _recent(key: tuple[str, str], now: float) -> deque[float]:
    times = _failures.setdefault(key, deque())
    while times and now - times[0] >= WINDOW_SECONDS:
        times.popleft()
    return times


def wait_seconds(username: str, address: str) -> int:
    """How long until this name may try again from this address; 0 when it may now."""
    now = time.monotonic()
    with _lock:
        times = _recent(_key(username, address), now)
        if len(times) < MAX_FAILURES:
            return 0
        return max(1, int(WINDOW_SECONDS - (now - times[0])) + 1)


def failed(username: str, address: str) -> None:
    with _lock:
        _recent(_key(username, address), time.monotonic()).append(time.monotonic())


def succeeded(username: str, address: str) -> None:
    with _lock:
        _failures.pop(_key(username, address), None)


def reset() -> None:
    """Forget every count (tests)."""
    with _lock:
        _failures.clear()
