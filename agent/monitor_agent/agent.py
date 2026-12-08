import logging
import queue
import threading
import time
from collections import deque
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor

from .api_client import ApiClient, ApiError
from .backoff import Backoff
from .checker import check_tcp
from .config import Settings
from .models import CheckResult, ConfigChange, ConfigChangeKind, SendOutcome, ServiceConfig
from .scheduler import Scheduler

TICK_SECONDS = 0.5

logger = logging.getLogger("monitor_agent")


def describe_change(change: ConfigChange) -> str:
    label = f"serviço {change.service_id} ({change.name})"
    if change.kind is ConfigChangeKind.ADDED:
        return f"{label} adicionado, intervalo {change.new_interval}s"
    if change.kind is ConfigChangeKind.REMOVED:
        return f"{label} removido da coleta (pausado, excluído ou desvinculado)"
    return f"{label} intervalo alterado: {change.old_interval}s -> {change.new_interval}s"


def describe_result(service: ServiceConfig | None, result: CheckResult) -> str:
    target = f"serviço {result.service_id}" + (f" ({service.name} {service.address})" if service else "")
    if result.available:
        return f"{target} ONLINE em {result.latency_ms}ms"
    return f"{target} OFFLINE: {result.error}"


class Agent:
    def __init__(
        self,
        settings: Settings,
        api: ApiClient,
        scheduler: Scheduler | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._settings = settings
        self._api = api
        self._scheduler = scheduler or Scheduler()
        self._clock = clock
        self._executor = ThreadPoolExecutor(max_workers=settings.max_workers, thread_name_prefix="tcp-check")
        self._finished_checks: queue.Queue[tuple[ServiceConfig, CheckResult | None]] = queue.Queue()
        self._pending_results: deque[CheckResult] = deque()
        self._stop_event = threading.Event()
        self._next_sync_at = 0.0
        self._sync_backoff = Backoff()
        self._send_backoff = Backoff()

    def stop(self) -> None:
        self._stop_event.set()

    def run(self) -> None:
        logger.info("agente iniciado: API %s, sync a cada %ss", self._settings.api_url, self._settings.sync_interval_seconds)
        try:
            while not self._stop_event.is_set():
                self.run_once()
                self._stop_event.wait(TICK_SECONDS)
        finally:
            self._shutdown()

    def run_once(self) -> None:
        now = self._clock()
        self._sync_config_if_due(now)
        self._dispatch_due_checks(now)
        self._collect_finished_checks()
        self._send_pending_results(now)

    def _sync_config_if_due(self, now: float) -> None:
        if now < self._next_sync_at:
            return
        try:
            services = self._api.fetch_services()
        except ApiError as error:
            delay = self._sync_backoff.register_failure(now)
            self._next_sync_at = now + delay
            logger.warning("falha ao buscar configuração (%s); mantendo a última conhecida, nova tentativa em %ss", error, delay)
            return

        if self._sync_backoff.failures:
            logger.info("configuração sincronizada novamente com a API")
        self._sync_backoff.reset()
        self._next_sync_at = now + self._settings.sync_interval_seconds
        for change in self._scheduler.apply_config(services, now):
            logger.info("config: %s", describe_change(change))

    def _dispatch_due_checks(self, now: float) -> None:
        for service in self._scheduler.due_services(now):
            self._scheduler.mark_started(service.id, now)
            future = self._executor.submit(check_tcp, service, self._settings.tcp_timeout_seconds)
            future.add_done_callback(lambda done, service=service: self._on_check_done(service, done))

    def _on_check_done(self, service: ServiceConfig, future: Future) -> None:
        try:
            self._finished_checks.put((service, future.result()))
        except Exception:
            logger.exception("falha ao executar a verificação do serviço %s", service.id)
            self._finished_checks.put((service, None))

    def _collect_finished_checks(self) -> None:
        while True:
            try:
                service, result = self._finished_checks.get_nowait()
            except queue.Empty:
                return
            self._scheduler.mark_finished(service.id)
            if result is None:
                continue
            logger.info("coleta: %s", describe_result(service, result))
            self._enqueue_result(result)

    def _enqueue_result(self, result: CheckResult) -> None:
        if len(self._pending_results) >= self._settings.max_pending_results:
            dropped = self._pending_results.popleft()
            logger.warning(
                "fila de envio cheia (%s); descartando a coleta mais antiga do serviço %s",
                self._settings.max_pending_results,
                dropped.service_id,
            )
        self._pending_results.append(result)

    def _send_pending_results(self, now: float) -> None:
        if not self._send_backoff.ready(now):
            return
        while self._pending_results:
            result = self._pending_results[0]
            sent = self._api.send_result(result)
            if sent.outcome is SendOutcome.RETRY:
                delay = self._send_backoff.register_failure(now)
                logger.warning(
                    "falha ao enviar coleta (%s); %s aguardando envio, nova tentativa em %ss",
                    sent.detail,
                    len(self._pending_results),
                    delay,
                )
                return
            self._pending_results.popleft()
            if sent.outcome is SendOutcome.DISCARDED:
                logger.warning("coleta do serviço %s recusada pela API e descartada (%s)", result.service_id, sent.detail)
            if self._send_backoff.failures:
                logger.info("envio restabelecido com a API")
            self._send_backoff.reset()

    def _shutdown(self) -> None:
        logger.info("encerrando: aguardando verificações em andamento")
        self._executor.shutdown(wait=True, cancel_futures=True)
        self._collect_finished_checks()
        self._send_backoff.reset()
        self._send_pending_results(self._clock())
        if self._pending_results:
            logger.warning("%s coleta(s) não enviada(s) foram perdidas no encerramento", len(self._pending_results))
        self._api.close()
        logger.info("agente encerrado")
