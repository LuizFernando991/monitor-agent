import socket
import time
from datetime import datetime, timezone

from .models import CheckResult, ServiceConfig

MAX_ERROR_LENGTH = 200


def describe_connection_error(error: OSError, timeout_seconds: float) -> str:
    if isinstance(error, TimeoutError):
        return f"Timeout após {timeout_seconds:g}s"
    if isinstance(error, ConnectionRefusedError):
        return "Conexão recusada"
    if isinstance(error, socket.gaierror):
        return "Host não encontrado"
    return (str(error) or type(error).__name__)[:MAX_ERROR_LENGTH]


def check_tcp(service: ServiceConfig, timeout_seconds: float) -> CheckResult:
    checked_at = datetime.now(timezone.utc)
    started = time.perf_counter()
    try:
        with socket.create_connection((service.host, service.port), timeout=timeout_seconds):
            latency_ms = round((time.perf_counter() - started) * 1000)
    except OSError as error:
        return CheckResult(
            service_id=service.id,
            checked_at=checked_at,
            available=False,
            latency_ms=None,
            error=describe_connection_error(error, timeout_seconds),
        )
    return CheckResult(
        service_id=service.id,
        checked_at=checked_at,
        available=True,
        latency_ms=latency_ms,
        error=None,
    )
