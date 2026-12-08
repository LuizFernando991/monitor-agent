import socket
from datetime import datetime, timezone

import pytest

from monitor_agent.checker import check_tcp, describe_connection_error
from monitor_agent.models import ServiceConfig


def service_at(host: str, port: int) -> ServiceConfig:
    return ServiceConfig(id=7, name="teste", host=host, port=port, interval_seconds=15)


@pytest.fixture
def listening_port():
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.bind(("127.0.0.1", 0))
    server.listen()
    yield server.getsockname()[1]
    server.close()


@pytest.fixture
def closed_port():
    probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    probe.bind(("127.0.0.1", 0))
    port = probe.getsockname()[1]
    probe.close()
    return port


def test_servico_escutando_fica_online_com_latencia(listening_port):
    result = check_tcp(service_at("127.0.0.1", listening_port), timeout_seconds=1)

    assert result.available is True
    assert result.error is None
    assert isinstance(result.latency_ms, int) and result.latency_ms >= 0


def test_porta_fechada_fica_offline_com_conexao_recusada(closed_port):
    result = check_tcp(service_at("127.0.0.1", closed_port), timeout_seconds=1)

    assert result.available is False
    assert result.latency_ms is None
    assert result.error == "Conexão recusada"


def test_host_inexistente_fica_offline_sem_quebrar_o_agente():
    result = check_tcp(service_at("host-que-nao-existe.invalid", 80), timeout_seconds=1)

    assert result.available is False
    assert result.error == "Host não encontrado"


def test_registra_o_horario_da_verificacao_em_utc(closed_port):
    before = datetime.now(timezone.utc)

    result = check_tcp(service_at("127.0.0.1", closed_port), timeout_seconds=1)

    assert result.checked_at.tzinfo is timezone.utc
    assert before <= result.checked_at <= datetime.now(timezone.utc)
    assert result.service_id == 7


@pytest.mark.parametrize(
    ("error", "expected"),
    [
        (TimeoutError(), "Timeout após 3s"),
        (ConnectionRefusedError(), "Conexão recusada"),
        (socket.gaierror(), "Host não encontrado"),
        (OSError("Network is unreachable"), "Network is unreachable"),
        (OSError(), "OSError"),
        (OSError("x" * 500), "x" * 200),
    ],
)
def test_traduz_erros_de_conexao(error, expected):
    assert describe_connection_error(error, timeout_seconds=3) == expected
