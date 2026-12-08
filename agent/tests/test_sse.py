from monitor_agent.models import SseEvent
from monitor_agent.sse import parse_sse_stream


def test_monta_um_evento_por_bloco_terminado_em_linha_em_branco():
    lines = ["event: check-request", "id: 7", 'data: {"request_id": 7}', "", "event: outro", "data: 2", ""]

    assert list(parse_sse_stream(lines)) == [
        SseEvent(event="check-request", data='{"request_id": 7}', id="7"),
        SseEvent(event="outro", data="2", id=None),
    ]


def test_ignora_comentarios_como_o_heartbeat():
    lines = [": connected", "", ": ping", "", "event: check-request", "data: {}", ""]

    assert list(parse_sse_stream(lines)) == [SseEvent(event="check-request", data="{}")]


def test_evento_sem_nome_e_message():
    assert list(parse_sse_stream(["data: oi", ""])) == [SseEvent(event="message", data="oi")]


def test_junta_varias_linhas_de_data_com_quebra_de_linha():
    assert list(parse_sse_stream(["data: a", "data: b", ""])) == [SseEvent(event="message", data="a\nb")]


def test_bloco_sem_data_nao_gera_evento():
    assert list(parse_sse_stream(["event: vazio", ""])) == []


def test_bloco_incompleto_no_fim_do_stream_e_descartado():
    assert list(parse_sse_stream(["event: check-request", "data: {}"])) == []


def test_aceita_quebra_de_linha_com_cr():
    assert list(parse_sse_stream(["data: x\r", "\r"])) == [SseEvent(event="message", data="x")]


def test_valor_sem_espaco_depois_dos_dois_pontos():
    assert list(parse_sse_stream(["event:check-request", "data:{}", ""])) == [
        SseEvent(event="check-request", data="{}")
    ]
