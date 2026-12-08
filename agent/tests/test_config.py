import pytest

from monitor_agent.config import ConfigError, read_agent_token


@pytest.fixture(autouse=True)
def clean_token_env(monkeypatch):
    monkeypatch.delenv("AGENT_TOKEN", raising=False)
    monkeypatch.delenv("AGENT_TOKEN_FILE", raising=False)


def test_usa_o_token_da_variavel_de_ambiente(monkeypatch):
    monkeypatch.setenv("AGENT_TOKEN", "  token-da-env  ")

    assert read_agent_token() == "token-da-env"


def test_le_o_token_do_arquivo_quando_nao_ha_variavel(monkeypatch, tmp_path):
    token_file = tmp_path / "token"
    token_file.write_text("token-do-arquivo\n", encoding="utf-8")
    monkeypatch.setenv("AGENT_TOKEN_FILE", str(token_file))

    assert read_agent_token() == "token-do-arquivo"


def test_variavel_tem_prioridade_sobre_o_arquivo(monkeypatch, tmp_path):
    token_file = tmp_path / "token"
    token_file.write_text("token-do-arquivo", encoding="utf-8")
    monkeypatch.setenv("AGENT_TOKEN", "token-da-env")
    monkeypatch.setenv("AGENT_TOKEN_FILE", str(token_file))

    assert read_agent_token() == "token-da-env"


def test_sem_token_nem_arquivo_e_erro_de_configuracao():
    with pytest.raises(ConfigError, match="AGENT_TOKEN não definido"):
        read_agent_token()


def test_arquivo_inexistente_e_erro_de_configuracao(monkeypatch, tmp_path):
    monkeypatch.setenv("AGENT_TOKEN_FILE", str(tmp_path / "nao-existe"))

    with pytest.raises(ConfigError, match="não foi possível ler AGENT_TOKEN_FILE"):
        read_agent_token()


def test_arquivo_vazio_e_erro_de_configuracao(monkeypatch, tmp_path):
    token_file = tmp_path / "token"
    token_file.write_text("\n", encoding="utf-8")
    monkeypatch.setenv("AGENT_TOKEN_FILE", str(token_file))

    with pytest.raises(ConfigError, match="está vazio"):
        read_agent_token()
