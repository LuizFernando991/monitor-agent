import json
import logging
import threading
import time
from collections.abc import Callable, Iterable

import requests

from .api_client import parse_check_request
from .backoff import Backoff
from .models import ManualCheckRequest, SseEvent
from .sse import parse_sse_stream

CHECK_REQUEST_EVENT = "check-request"
CONNECT_TIMEOUT_SECONDS = 5
READ_TIMEOUT_SECONDS = 45
STOP_JOIN_TIMEOUT_SECONDS = 2

logger = logging.getLogger("monitor_agent")


class EventStreamError(Exception):
    pass


class EventStreamListener:
    def __init__(
        self,
        base_url: str,
        token: str,
        on_check_request: Callable[[ManualCheckRequest], None],
        session: requests.Session | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._url = f"{base_url.rstrip('/')}/agent/events"
        self._on_check_request = on_check_request
        self._session = session or requests.Session()
        self._session.headers.update(
            {"Authorization": f"Bearer {token}", "User-Agent": "monitor-agent/1.0", "Accept": "text/event-stream"}
        )
        self._clock = clock
        self._backoff = Backoff()
        self._stop_event = threading.Event()
        self._response_lock = threading.Lock()
        self._response: requests.Response | None = None
        self._thread = threading.Thread(target=self._run, name="agent-events", daemon=True)

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        with self._response_lock:
            if self._response is not None:
                self._response.close()
        if self._thread.is_alive():
            self._thread.join(STOP_JOIN_TIMEOUT_SECONDS)
        self._session.close()

    def _run(self) -> None:
        while not self._stop_event.is_set():
            try:
                self._listen()
                reason = "conexão encerrada pela API"
            except (requests.RequestException, EventStreamError) as error:
                reason = str(error) or error.__class__.__name__
            except Exception:
                logger.exception("falha inesperada no canal de eventos")
                reason = "falha inesperada"
            if self._stop_event.is_set():
                return
            delay = self._backoff.register_failure(self._clock())
            logger.warning("canal de eventos desconectado (%s); reconectando em %ss", reason, delay)
            self._stop_event.wait(delay)

    def _listen(self) -> None:
        response = self._session.get(self._url, stream=True, timeout=(CONNECT_TIMEOUT_SECONDS, READ_TIMEOUT_SECONDS))
        with self._response_lock:
            self._response = response
        try:
            if response.status_code != 200:
                raise EventStreamError(f"API respondeu {response.status_code}")
            if self._stop_event.is_set():
                return
            self._backoff.reset()
            logger.info("canal de eventos conectado: verificações manuais chegam na hora")
            self.consume(response.iter_lines(chunk_size=None, decode_unicode=True))
        finally:
            with self._response_lock:
                self._response = None
            response.close()

    def consume(self, lines: Iterable[str]) -> None:
        for event in parse_sse_stream(lines):
            if self._stop_event.is_set():
                return
            self.handle_event(event)

    def handle_event(self, event: SseEvent) -> None:
        if event.event != CHECK_REQUEST_EVENT:
            return
        try:
            request = parse_check_request(json.loads(event.data))
        except (ValueError, KeyError, TypeError) as error:
            logger.warning("evento de verificação manual inválido ignorado: %s", error)
            return
        self._on_check_request(request)
