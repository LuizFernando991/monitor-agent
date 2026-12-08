from monitor_agent.models import ConfigChangeKind, ServiceConfig
from monitor_agent.scheduler import Scheduler


def service(service_id: int = 1, interval: int = 15, name: str = "web") -> ServiceConfig:
    return ServiceConfig(id=service_id, name=name, host="localhost", port=9000 + service_id, interval_seconds=interval)


def test_servico_novo_entra_na_agenda_para_execucao_imediata():
    scheduler = Scheduler()

    changes = scheduler.apply_config([service(1)], now=100)

    assert [change.kind for change in changes] == [ConfigChangeKind.ADDED]
    assert scheduler.due_services(now=100) == [service(1)]


def test_respeita_o_intervalo_do_servico_depois_da_primeira_coleta():
    scheduler = Scheduler()
    scheduler.apply_config([service(1, interval=15)], now=100)
    scheduler.mark_started(1, now=100)
    scheduler.mark_finished(1)

    assert scheduler.due_services(now=114.9) == []
    assert scheduler.due_services(now=115) == [service(1, interval=15)]


def test_cada_servico_segue_o_proprio_intervalo():
    scheduler = Scheduler()
    scheduler.apply_config([service(1, interval=5), service(2, interval=15)], now=100)
    for service_id in (1, 2):
        scheduler.mark_started(service_id, now=100)
        scheduler.mark_finished(service_id)

    assert [s.id for s in scheduler.due_services(now=105)] == [1]
    assert [s.id for s in scheduler.due_services(now=115)] == [1, 2]


def test_servico_que_some_da_config_sai_da_agenda():
    scheduler = Scheduler()
    scheduler.apply_config([service(1), service(2)], now=100)

    changes = scheduler.apply_config([service(2)], now=105)

    assert [(change.kind, change.service_id) for change in changes] == [(ConfigChangeKind.REMOVED, 1)]
    assert [s.id for s in scheduler.due_services(now=1000)] == [2]


def test_servico_retomado_volta_com_execucao_imediata():
    scheduler = Scheduler()
    scheduler.apply_config([service(1)], now=100)
    scheduler.mark_started(1, now=100)
    scheduler.mark_finished(1)
    scheduler.apply_config([], now=101)

    changes = scheduler.apply_config([service(1)], now=102)

    assert [change.kind for change in changes] == [ConfigChangeKind.ADDED]
    assert scheduler.due_services(now=102) == [service(1)]


def test_intervalo_reduzido_vale_a_partir_da_ultima_coleta():
    scheduler = Scheduler()
    scheduler.apply_config([service(1, interval=15)], now=100)
    scheduler.mark_started(1, now=100)
    scheduler.mark_finished(1)

    changes = scheduler.apply_config([service(1, interval=2)], now=101)

    assert changes[0].kind is ConfigChangeKind.INTERVAL_CHANGED
    assert (changes[0].old_interval, changes[0].new_interval) == (15, 2)
    assert scheduler.due_services(now=101.9) == []
    assert scheduler.due_services(now=102) == [service(1, interval=2)]


def test_intervalo_reduzido_abaixo_do_tempo_ja_passado_dispara_na_hora():
    scheduler = Scheduler()
    scheduler.apply_config([service(1, interval=60)], now=100)
    scheduler.mark_started(1, now=100)
    scheduler.mark_finished(1)

    scheduler.apply_config([service(1, interval=5)], now=130)

    assert scheduler.due_services(now=130) == [service(1, interval=5)]


def test_intervalo_aumentado_adia_a_proxima_coleta():
    scheduler = Scheduler()
    scheduler.apply_config([service(1, interval=5)], now=100)
    scheduler.mark_started(1, now=100)
    scheduler.mark_finished(1)

    scheduler.apply_config([service(1, interval=30)], now=101)

    assert scheduler.due_services(now=105) == []
    assert scheduler.due_services(now=130) == [service(1, interval=30)]


def test_config_igual_nao_gera_mudanca():
    scheduler = Scheduler()
    scheduler.apply_config([service(1)], now=100)

    assert scheduler.apply_config([service(1)], now=105) == []


def test_nao_dispara_o_mesmo_servico_enquanto_a_verificacao_anterior_roda():
    scheduler = Scheduler()
    scheduler.apply_config([service(1, interval=1)], now=100)
    scheduler.mark_started(1, now=100)

    assert scheduler.due_services(now=105) == []

    scheduler.mark_finished(1)
    assert scheduler.due_services(now=105) == [service(1, interval=1)]


def test_mark_started_de_servico_removido_e_ignorado():
    scheduler = Scheduler()

    scheduler.mark_started(99, now=100)

    assert scheduler.due_services(now=100) == []


def test_verificacao_manual_marca_em_andamento_sem_mexer_na_agenda():
    scheduler = Scheduler()
    scheduler.apply_config([service(1, interval=15)], now=0)
    scheduler.mark_started(1, now=0)
    scheduler.mark_finished(1)

    scheduler.mark_in_flight(1)

    assert scheduler.is_in_flight(1)
    assert scheduler.due_services(now=15) == []
    scheduler.mark_finished(1)
    assert not scheduler.is_in_flight(1)
    assert scheduler.due_services(now=15) == [service(1, interval=15)]


def test_verificacao_manual_de_servico_fora_da_agenda_tambem_fica_em_andamento():
    scheduler = Scheduler()

    scheduler.mark_in_flight(5)

    assert scheduler.is_in_flight(5)

