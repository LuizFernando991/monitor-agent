from dataclasses import dataclass

from .models import ConfigChange, ConfigChangeKind, ServiceConfig


@dataclass
class ScheduledService:
    config: ServiceConfig
    next_due: float
    last_started: float | None = None


class Scheduler:
    def __init__(self) -> None:
        self._services: dict[int, ScheduledService] = {}
        self._in_flight: set[int] = set()

    @property
    def service_ids(self) -> set[int]:
        return set(self._services)

    def apply_config(self, services: list[ServiceConfig], now: float) -> list[ConfigChange]:
        incoming = {service.id: service for service in services}
        changes: list[ConfigChange] = []

        for service_id in list(self._services):
            if service_id not in incoming:
                removed = self._services.pop(service_id)
                changes.append(ConfigChange(ConfigChangeKind.REMOVED, service_id, removed.config.name))

        for service_id, config in incoming.items():
            scheduled = self._services.get(service_id)
            if scheduled is None:
                self._services[service_id] = ScheduledService(config=config, next_due=now)
                changes.append(
                    ConfigChange(ConfigChangeKind.ADDED, service_id, config.name, new_interval=config.interval_seconds)
                )
                continue

            old_interval = scheduled.config.interval_seconds
            if config.interval_seconds != old_interval:
                reference = scheduled.last_started if scheduled.last_started is not None else now
                scheduled.next_due = reference + config.interval_seconds
                changes.append(
                    ConfigChange(
                        ConfigChangeKind.INTERVAL_CHANGED,
                        service_id,
                        config.name,
                        old_interval=old_interval,
                        new_interval=config.interval_seconds,
                    )
                )
            scheduled.config = config

        return changes

    def due_services(self, now: float) -> list[ServiceConfig]:
        return [
            scheduled.config
            for service_id, scheduled in self._services.items()
            if scheduled.next_due <= now and service_id not in self._in_flight
        ]

    def mark_started(self, service_id: int, now: float) -> None:
        scheduled = self._services.get(service_id)
        if scheduled is None:
            return
        self._in_flight.add(service_id)
        scheduled.last_started = now
        scheduled.next_due = now + scheduled.config.interval_seconds

    def is_in_flight(self, service_id: int) -> bool:
        return service_id in self._in_flight

    def mark_in_flight(self, service_id: int) -> None:
        self._in_flight.add(service_id)

    def mark_finished(self, service_id: int) -> None:
        self._in_flight.discard(service_id)
