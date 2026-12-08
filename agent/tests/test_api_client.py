from dataclasses import replace
from datetime import datetime, timezone
from unittest.mock import Mock

import pytest
import requests

from monitor_agent.api_client import ApiClient, ApiError, parse_check_request
from monitor_agent.models import CheckResult, ManualCheckRequest, SendOutcome, ServiceConfig

RESULT = CheckResult(
    service_id=8,
    checked_at=datetime(2026, 12, 8, 12, 0, 0, tzinfo=timezone.utc),
    available=False,
    latency_ms=None,
    error="Conexão recusada",
)


def response(status_code: int, body=None) -> Mock:
    mock = Mock(status_code=status_code, text=str(body))
    mock.json.return_value = body
    return mock


@pytest.fixture
def client():
    api = ApiClient("http://api.local/", "token-de-teste")
    api._session = Mock(headers={})
    return api


def test_envia_token_no_header_authorization():
    api = ApiClient("http://api.local", "token-de-teste")

    assert api._session.headers["Authorization"] == "Bearer token-de-teste"


def test_busca_config_e_converte_para_service_config(client):
    client._session.get.return_value = response(
        200, [{"id": 8, "name": "web", "host": "localhost", "port": 9001, "interval_seconds": 5}]
    )

    services = client.fetch_services()

    client._session.get.assert_called_once_with("http://api.local/agent/services", timeout=5.0)
    assert services == [ServiceConfig(id=8, name="web", host="localhost", port=9001, interval_seconds=5)]


@pytest.mark.parametrize(
    ("api_response", "message"),
    [
        (response(401, {"error": {"message": "Credencial ausente ou inválida"}}), "Token do agente recusado"),
        (response(500, {"error": {"message": "Erro interno"}}), "500: Erro interno"),
        (response(200, [{"id": 8}]), "Resposta de configuração inválida"),
    ],
)
def test_falhas_na_config_viram_api_error(client, api_response, message):
    client._session.get.return_value = api_response

    with pytest.raises(ApiError, match=message):
        client.fetch_services()


def test_api_fora_do_ar_na_config_vira_api_error(client):
    client._session.get.side_effect = requests.ConnectionError()

    with pytest.raises(ApiError, match="API inacessível"):
        client.fetch_services()


def test_envia_o_resultado_no_formato_da_api(client):
    client._session.post.return_value = response(201, {})

    client.send_result(RESULT)

    client._session.post.assert_called_once_with(
        "http://api.local/agent/results",
        json={
            "service_id": 8,
            "checked_at": "2026-12-08T12:00:00.000+00:00",
            "available": False,
            "latency_ms": None,
            "error": "Conexão recusada",
        },
        timeout=5.0,
    )


@pytest.mark.parametrize(
    ("status_code", "outcome"),
    [
        (201, SendOutcome.SENT),
        (400, SendOutcome.DISCARDED),
        (404, SendOutcome.DISCARDED),
        (409, SendOutcome.DISCARDED),
        (401, SendOutcome.RETRY),
        (500, SendOutcome.RETRY),
        (503, SendOutcome.RETRY),
    ],
)
def test_classifica_a_resposta_do_envio(client, status_code, outcome):
    client._session.post.return_value = response(status_code, {"error": {"message": "motivo"}})

    assert client.send_result(RESULT).outcome is outcome


def test_descarte_traz_o_motivo_dado_pela_api(client):
    client._session.post.return_value = response(409, {"error": {"message": "Serviço pausado: resultado descartado"}})

    assert client.send_result(RESULT).detail == "409: Serviço pausado: resultado descartado"


def test_api_fora_do_ar_no_envio_pede_nova_tentativa(client):
    client._session.post.side_effect = requests.Timeout()

    sent = client.send_result(RESULT)

    assert sent.outcome is SendOutcome.RETRY
    assert "Timeout" in sent.detail


def test_coleta_de_verificacao_manual_leva_o_request_id(client):
    client._session.post.return_value = response(201, {})

    client.send_result(replace(RESULT, request_id=30))

    assert client._session.post.call_args.kwargs["json"]["request_id"] == 30


def test_coleta_agendada_nao_envia_request_id(client):
    client._session.post.return_value = response(201, {})

    client.send_result(RESULT)

    assert "request_id" not in client._session.post.call_args.kwargs["json"]


def test_converte_o_evento_de_verificacao_manual():
    data = {"request_id": 30, "service": {"id": 8, "name": "web", "host": "localhost", "port": 9001, "interval_seconds": 5}}

    assert parse_check_request(data) == ManualCheckRequest(30, ServiceConfig(8, "web", "localhost", 9001, 5))

