import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class ConfigError(Exception):
    pass


@dataclass(frozen=True)
class Settings:
    api_url: str
    agent_token: str
    sync_interval_seconds: float
    tcp_timeout_seconds: float
    max_workers: int
    max_pending_results: int


def read_positive_number(name: str, default: float, cast: type = float):
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return cast(default)
    try:
        value = cast(raw)
    except ValueError as error:
        raise ConfigError(f"{name} precisa ser numérico, recebeu {raw!r}") from error
    if value <= 0:
        raise ConfigError(f"{name} precisa ser maior que zero, recebeu {raw!r}")
    return value


def read_agent_token() -> str:
    token = os.environ.get("AGENT_TOKEN", "").strip()
    if token:
        return token

    token_file = os.environ.get("AGENT_TOKEN_FILE", "").strip()
    if not token_file:
        raise ConfigError(
            "AGENT_TOKEN não definido. Rode o seed da API ou POST /api/agents e copie o token para o .env, "
            "ou aponte AGENT_TOKEN_FILE para um arquivo com o token"
        )

    try:
        token = Path(token_file).read_text(encoding="utf-8").strip()
    except OSError as error:
        raise ConfigError(f"não foi possível ler AGENT_TOKEN_FILE ({token_file}): {error.strerror}") from error
    if not token:
        raise ConfigError(f"AGENT_TOKEN_FILE ({token_file}) está vazio")
    return token


def load_settings() -> Settings:
    load_dotenv(ROOT_ENV_FILE, override=False)
    token = read_agent_token()

    return Settings(
        api_url=os.environ.get("API_URL", "http://localhost:3000").strip(),
        agent_token=token,
        sync_interval_seconds=read_positive_number("AGENT_SYNC_INTERVAL_SECONDS", 5),
        tcp_timeout_seconds=read_positive_number("AGENT_TCP_TIMEOUT_SECONDS", 3),
        max_workers=read_positive_number("AGENT_MAX_WORKERS", 10, int),
        max_pending_results=read_positive_number("AGENT_MAX_PENDING_RESULTS", 1000, int),
    )
