import json
from unittest.mock import Mock

import pytest
import requests

from monitor_agent.event_stream import EventStreamError, EventStreamListener
from monitor_agent.models import ManualCheckRequest, ServiceConfig

SERVICE_DATA = {"id": 8, "name": "web", "host": "localhost", "port": 9001, "interval_seconds": 5}


def check_request_lines(request_id: int, service: dict = SERVICE_DATA) -> list[str]:
    return [
        "event: check-request",
        f"id: {request_id}",
        f"data: {json.dumps({'request_id': request_id, 'service': service})}",
        "",
    ]


@pytest.fixture
def received():
    return []


@pytest.fixture
def session():
    return Mock(headers={})


@pytest.fixture
def listener(received, session):
    return EventStreamListener("http://api.local/", "token-de-teste", received.append, session=session)


def test_conecta_no_canal_do_agente_com_token(listener, session):
    assert listener._url == "http://api.local/agent/events"
    assert session.headers["Authorization"] == "Bearer token-de-teste"
    assert session.headers["Accept"] == "text/event-stream"


def test_entrega_cada_pedido_de_verificacao_recebido(listener, received):
    listener.consume([": connected", "", *check_request_lines(7), ": ping", "", *check_request_lines(8)])

    assert received == [
        ManualCheckRequest(request_id=7, service=ServiceConfig(8, "web", "localhost", 9001, 5)),
        ManualCheckRequest(request_id=8, service=ServiceConfig(8, "web", "localhost", 9001, 5)),
    ]


def test_ignora_eventos_de_outros_tipos(listener, received):
    listener.consume(["event: outro", "data: {}", ""])

    assert received == []


@pytest.mark.parametrize(
    "data",
    ["nao-e-json", json.dumps({"service": SERVICE_DATA}), json.dumps({"request_id": 7, "service": {"id": 8}})],
)
def test_ignora_pedido_malformado_sem_derrubar_o_canal(listener, received, data):
    listener.consume(["event: check-request", f"data: {data}", "", *check_request_lines(9)])

    assert [request.request_id for request in received] == [9]


def test_resposta_diferente_de_200_vira_erro_do_canal(listener, session):
    session.get.return_value = Mock(status_code=401)

    with pytest.raises(EventStreamError, match="401"):
        listener._listen()
    session.get.return_value.close.assert_called_once()


def test_abre_o_stream_com_timeout_de_leitura_maior_que_o_heartbeat(listener, session, received):
    response = Mock(status_code=200)
    response.iter_lines.return_value = iter(check_request_lines(7))
    session.get.return_value = response

    listener._listen()

    session.get.assert_called_once_with("http://api.local/agent/events", stream=True, timeout=(5, 45))
    response.iter_lines.assert_called_once_with(chunk_size=None, decode_unicode=True)
    assert [request.request_id for request in received] == [7]


def test_reconecta_com_backoff_quando_o_canal_cai(listener, session):
    session.get.side_effect = [requests.ConnectionError("recusada"), requests.ConnectionError("recusada")]
    waits = []

    def stop_after_second_wait(delay):
        waits.append(delay)
        if len(waits) == 2:
            listener._stop_event.set()
        return False

    listener._stop_event.wait = stop_after_second_wait
    listener._run()

    assert waits == [1.0, 2.0]


def test_stop_fecha_a_conexao_aberta(listener, session):
    response = Mock()
    listener._response = response

    listener.stop()

    response.close.assert_called_once()
    session.close.assert_called_once()
