import logging
import signal
import sys

from .agent import Agent
from .api_client import ApiClient
from .config import ConfigError, load_settings
from .event_stream import EventStreamListener


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(message)s")

    try:
        settings = load_settings()
    except ConfigError as error:
        logging.error("configuração inválida: %s", error)
        return 1

    agent = Agent(settings, ApiClient(settings.api_url, settings.agent_token))
    events = EventStreamListener(settings.api_url, settings.agent_token, agent.submit_manual_check)
    signal.signal(signal.SIGINT, lambda *_: agent.stop())
    signal.signal(signal.SIGTERM, lambda *_: agent.stop())
    events.start()
    try:
        agent.run()
    finally:
        events.stop()
    return 0


if __name__ == "__main__":
    sys.exit(main())
