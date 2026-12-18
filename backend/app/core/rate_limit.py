from __future__ import annotations

import time
from collections import defaultdict, deque
from threading import Lock

from app.core.exceptions import RateLimitedError


class RateLimiter:
    """Small in-process sliding-window limiter. Each worker process keeps its own window."""

    def __init__(self) -> None:
        self._events: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str, limit: int, window_seconds: int = 60) -> None:
        now = time.monotonic()
        with self._lock:
            bucket = self._events[key]
            while bucket and bucket[0] <= now - window_seconds:
                bucket.popleft()
            if len(bucket) >= limit:
                retry_after = int(window_seconds - (now - bucket[0])) + 1
                raise RateLimitedError(
                    "Too many requests. Wait a moment and try again.",
                    details={"retry_after_seconds": max(retry_after, 1)},
                )
            bucket.append(now)

    def reset(self) -> None:
        with self._lock:
            self._events.clear()


rate_limiter = RateLimiter()
