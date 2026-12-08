import logging
import socket
import threading
import time

STABLE_PORT = 8001
FLAPPING_PORT = 8002
FLAPPING_UP_SECONDS = 40
FLAPPING_DOWN_SECONDS = 20
ACCEPT_TIMEOUT_SECONDS = 1

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")


def accept_until(server: socket.socket, deadline: float | None) -> None:
    server.settimeout(ACCEPT_TIMEOUT_SECONDS)
    while deadline is None or time.monotonic() < deadline:
        try:
            connection, _ = server.accept()
            connection.close()
        except TimeoutError:
            continue


def serve_stable(port: int) -> None:
    with socket.create_server(("0.0.0.0", port)) as server:
        logging.info("porta %s no ar (sempre)", port)
        accept_until(server, None)


def serve_flapping(port: int, up_seconds: int, down_seconds: int) -> None:
    while True:
        with socket.create_server(("0.0.0.0", port)) as server:
            logging.info("porta %s no ar por %ss", port, up_seconds)
            accept_until(server, time.monotonic() + up_seconds)
        logging.info("porta %s fora do ar por %ss", port, down_seconds)
        time.sleep(down_seconds)


if __name__ == "__main__":
    threading.Thread(target=serve_stable, args=(STABLE_PORT,), daemon=True).start()
    serve_flapping(FLAPPING_PORT, FLAPPING_UP_SECONDS, FLAPPING_DOWN_SECONDS)
