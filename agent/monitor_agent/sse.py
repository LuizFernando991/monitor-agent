from collections.abc import Iterable, Iterator

from .models import SseEvent

DEFAULT_EVENT = "message"


def parse_sse_stream(lines: Iterable[str]) -> Iterator[SseEvent]:
    event = DEFAULT_EVENT
    event_id: str | None = None
    data_lines: list[str] = []

    for raw_line in lines:
        line = raw_line.rstrip("\r")
        if line == "":
            if data_lines:
                yield SseEvent(event=event, data="\n".join(data_lines), id=event_id)
            event, event_id, data_lines = DEFAULT_EVENT, None, []
            continue
        if line.startswith(":"):
            continue

        field, _, value = line.partition(":")
        if value.startswith(" "):
            value = value[1:]
        if field == "event":
            event = value
        elif field == "data":
            data_lines.append(value)
        elif field == "id":
            event_id = value
