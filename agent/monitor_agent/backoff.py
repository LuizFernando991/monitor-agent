class Backoff:
    def __init__(self, base_seconds: float = 1.0, max_seconds: float = 30.0) -> None:
        self._base_seconds = base_seconds
        self._max_seconds = max_seconds
        self._failures = 0
        self._next_attempt_at = 0.0

    @property
    def failures(self) -> int:
        return self._failures

    def ready(self, now: float) -> bool:
        return now >= self._next_attempt_at

    def register_failure(self, now: float) -> float:
        delay = min(self._base_seconds * (2**self._failures), self._max_seconds)
        self._failures += 1
        self._next_attempt_at = now + delay
        return delay

    def reset(self) -> None:
        self._failures = 0
        self._next_attempt_at = 0.0
