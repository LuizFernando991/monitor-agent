from dataclasses import dataclass
from datetime import datetime
from enum import Enum


@dataclass(frozen=True)
class ServiceConfig:
    id: int
    name: str
    host: str
    port: int
    interval_seconds: int

    @property
    def address(self) -> str:
        return f"{self.host}:{self.port}"


@dataclass(frozen=True)
class CheckResult:
    service_id: int
    checked_at: datetime
    available: bool
    latency_ms: int | None
    error: str | None
    request_id: int | None = None

    def to_payload(self) -> dict:
        payload = {
            "service_id": self.service_id,
            "checked_at": self.checked_at.isoformat(timespec="milliseconds"),
            "available": self.available,
            "latency_ms": self.latency_ms,
            "error": self.error,
        }
        if self.request_id is not None:
            payload["request_id"] = self.request_id
        return payload


@dataclass(frozen=True)
class ManualCheckRequest:
    request_id: int
    service: ServiceConfig


@dataclass(frozen=True)
class SseEvent:
    event: str
    data: str
    id: str | None = None


class ConfigChangeKind(Enum):
    ADDED = "added"
    REMOVED = "removed"
    INTERVAL_CHANGED = "interval_changed"


@dataclass(frozen=True)
class ConfigChange:
    kind: ConfigChangeKind
    service_id: int
    name: str
    old_interval: int | None = None
    new_interval: int | None = None


class SendOutcome(Enum):
    SENT = "sent"
    DISCARDED = "discarded"
    RETRY = "retry"


@dataclass(frozen=True)
class SendResult:
    outcome: SendOutcome
    detail: str = ""
