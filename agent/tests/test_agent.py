from datetime import datetime, timezone
from unittest.mock import Mock

import pytest

from monitor_agent.agent import Agent
from monitor_agent.api_client import ApiError
from monitor_agent.config import Settings
from monitor_agent.models import CheckResult, ManualCheckRequest, SendOutcome, SendResult, ServiceConfig

SETTINGS = Settings(
    api_url="http://api.local",
    agent_token="token",
    sync_interval_seconds=5,
    tcp_timeout_seconds=1,
    max_workers=2,
    max_pending_results=3,
)


def result(service_id: int) -> CheckResult:
    return CheckResult(service_id, datetime.now(timezone.utc), True, 1, None)


class FakeClock:
    def __init__(self, now: float = 1000.0) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def api():
    fake = Mock()
    fake.fetch_services.return_value = []
    fake.send_result.return_value = SendResult(SendOutcome.SENT)
    return fake


@pytest.fixture
def clock():
    return FakeClock()


@pytest.fixture
def agent(api, clock):
    instance = Agent(SETTINGS, api, clock=clock)
    yield instance
    instance._executor.shutdown(wait=True)


def test_continua_com_a_ultima_config_quando_a_api_cai(agent, api, clock):
    api.fetch_services.return_value = [ServiceConfig(1, "web", "localhost", 9001, 5)]
    agent._sync_config_if_due(clock())

    api.fetch_services.side_effect = ApiError("API inacessível")
    clock.now += 5
    agent._sync_config_if_due(clock())

    assert agent._scheduler.service_ids == {1}


def test_aplica_backoff_na_sincronizacao_depois_de_falha(agent, api, clock):
    api.fetch_services.side_effect = ApiError("API inacessível")
    agent._sync_config_if_due(clock())
    clock.now += 0.5
    agent._sync_config_if_due(clock())

    assert api.fetch_services.call_count == 1


def test_envia_todas_as_coletas_pendentes_em_ordem(agent, api, clock):
    for service_id in (1, 2, 3):
        agent._enqueue_result(result(service_id))

    agent._send_pending_results(clock())

    assert [call.args[0].service_id for call in api.send_result.call_args_list] == [1, 2, 3]
    assert len(agent._pending_results) == 0


def test_coleta_recusada_pela_api_e_descartada_e_o_envio_segue(agent, api, clock):
    api.send_result.side_effect = [
        SendResult(SendOutcome.DISCARDED, "409: Serviço pausado"),
        SendResult(SendOutcome.SENT),
    ]
    agent._enqueue_result(result(1))
    agent._enqueue_result(result(2))

    agent._send_pending_results(clock())

    assert len(agent._pending_results) == 0


def test_falha_de_envio_mantem_a_coleta_na_fila_e_para_de_tentar(agent, api, clock):
    api.send_result.return_value = SendResult(SendOutcome.RETRY, "API inacessível")
    agent._enqueue_result(result(1))
    agent._enqueue_result(result(2))

    agent._send_pending_results(clock())

    assert api.send_result.call_count == 1
    assert [r.service_id for r in agent._pending_results] == [1, 2]


def test_respeita_o_backoff_antes_de_reenviar(agent, api, clock):
    api.send_result.return_value = SendResult(SendOutcome.RETRY, "API inacessível")
    agent._enqueue_result(result(1))
    agent._send_pending_results(clock())

    clock.now += 0.5
    agent._send_pending_results(clock())
    assert api.send_result.call_count == 1

    api.send_result.return_value = SendResult(SendOutcome.SENT)
    clock.now += 1
    agent._send_pending_results(clock())
    assert api.send_result.call_count == 2
    assert len(agent._pending_results) == 0


def test_fila_cheia_descarta_a_coleta_mais_antiga(agent):
    for service_id in (1, 2, 3, 4):
        agent._enqueue_result(result(service_id))

    assert [r.service_id for r in agent._pending_results] == [2, 3, 4]


def test_falha_inesperada_na_verificacao_libera_o_servico_sem_gerar_coleta(agent):
    service = ServiceConfig(1, "web", "localhost", 9001, 5)
    agent._scheduler.apply_config([service], now=1000)
    agent._scheduler.mark_started(1, now=1000)
    failed = Mock()
    failed.result.side_effect = RuntimeError("bug")

    agent._on_check_done(service, failed)
    agent._collect_finished_checks()

    assert len(agent._pending_results) == 0
    assert agent._scheduler.due_services(now=1005) == [service]


def manual_request(request_id: int, service: ServiceConfig) -> ManualCheckRequest:
    return ManualCheckRequest(request_id=request_id, service=service)


def test_pedido_manual_dispara_o_teste_na_hora_sem_mexer_na_agenda(agent, monkeypatch):
    service = ServiceConfig(1, "web", "localhost", 9001, 60)
    agent._scheduler.apply_config([service], now=1000)
    agent._scheduler.mark_started(1, now=1000)
    agent._scheduler.mark_finished(1)
    submitted = []
    monkeypatch.setattr(agent, "_submit_check", lambda svc, request_id=None: submitted.append((svc.id, request_id)))

    agent.submit_manual_check(manual_request(30, service))
    agent._dispatch_manual_checks()

    assert submitted == [(1, 30)]
    assert agent._scheduler.is_in_flight(1)
    assert agent._scheduler._services[1].next_due == 1060


def test_pedido_manual_acorda_o_loop(agent):
    agent.submit_manual_check(manual_request(30, ServiceConfig(1, "web", "localhost", 9001, 5)))

    assert agent._wake_event.is_set()


def test_pedido_manual_espera_o_teste_em_andamento_do_mesmo_servico(agent, monkeypatch):
    service = ServiceConfig(1, "web", "localhost", 9001, 5)
    agent._scheduler.apply_config([service], now=1000)
    agent._scheduler.mark_started(1, now=1000)
    submitted = []
    monkeypatch.setattr(agent, "_submit_check", lambda svc, request_id=None: submitted.append(request_id))

    agent.submit_manual_check(manual_request(30, service))
    agent._dispatch_manual_checks()
    assert submitted == []

    agent._scheduler.mark_finished(1)
    agent._dispatch_manual_checks()
    assert submitted == [30]


def test_pedido_manual_repetido_executa_uma_vez_so(agent, monkeypatch):
    service = ServiceConfig(1, "web", "localhost", 9001, 5)
    submitted = []
    monkeypatch.setattr(agent, "_submit_check", lambda svc, request_id=None: submitted.append(request_id))

    agent.submit_manual_check(manual_request(30, service))
    agent._dispatch_manual_checks()
    agent._scheduler.mark_finished(1)
    agent.submit_manual_check(manual_request(30, service))
    agent._dispatch_manual_checks()

    assert submitted == [30]


def test_resultado_do_teste_manual_vai_para_a_fila_com_o_request_id(agent):
    service = ServiceConfig(1, "web", "localhost", 9001, 5)
    agent._scheduler.mark_in_flight(1)
    done = Mock()
    done.result.return_value = result(1)

    agent._on_check_done(service, done, request_id=30)
    agent._collect_finished_checks()

    assert [r.request_id for r in agent._pending_results] == [30]
    assert not agent._scheduler.is_in_flight(1)


def test_teste_agendado_vai_para_a_fila_sem_request_id(agent):
    service = ServiceConfig(1, "web", "localhost", 9001, 5)
    done = Mock()
    done.result.return_value = result(1)

    agent._on_check_done(service, done)
    agent._collect_finished_checks()

    assert [r.request_id for r in agent._pending_results] == [None]


def test_stop_acorda_o_loop_para_encerrar_na_hora(agent):
    agent.stop()

    assert agent._wake_event.is_set()

