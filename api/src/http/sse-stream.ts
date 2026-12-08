import type { FastifyReply, FastifyRequest } from "fastify";
import { formatSseMessage } from "./sse-message.js";
import type { SseStream } from "./types/sse.types.js";

export const SSE_HEARTBEAT_MS = 15_000;

const openStreams = new Set<SseStream>();

export function openSseStream(request: FastifyRequest, reply: FastifyReply, heartbeatMs = SSE_HEARTBEAT_MS): SseStream {
  reply.hijack();
  const raw = reply.raw;
  for (const [name, value] of Object.entries(reply.getHeaders())) {
    if (value !== undefined) raw.setHeader(name, value);
  }
  raw.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  raw.write(": connected\n\n");

  const closeHandlers: Array<() => void> = [];
  const heartbeat = setInterval(() => raw.write(": ping\n\n"), heartbeatMs);
  let closed = false;

  function release() {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    openStreams.delete(stream);
    for (const handler of closeHandlers) handler();
  }

  const stream: SseStream = {
    send(message) {
      if (!closed) raw.write(formatSseMessage(message));
    },
    onClose(handler) {
      closeHandlers.push(handler);
    },
    close() {
      release();
      raw.end();
    },
  };

  request.raw.on("close", release);
  openStreams.add(stream);
  return stream;
}

export function closeAllSseStreams(): void {
  for (const stream of [...openStreams]) stream.close();
}
