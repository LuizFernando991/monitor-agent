import logging
import signal
import sys

from .agent import Agent
from .api_client import ApiClient
from .config import ConfigError, load_settings


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(message)s")

    try:
        settings = load_settings()
    except ConfigError as error:
        logging.error("configuração inválida: %s", error)
        return 1

    agent = Agent(settings, ApiClient(settings.api_url, settings.agent_token))
    signal.signal(signal.SIGINT, lambda *_: agent.stop())
    signal.signal(signal.SIGTERM, lambda *_: agent.stop())
    agent.run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
