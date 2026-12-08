import type { SseMessage } from "./types/sse.types.js";

export function formatSseMessage({ event, id, data }: SseMessage): string {
  const lines = [`event: ${event}`];
  if (id !== undefined) lines.push(`id: ${id}`);
  lines.push(`data: ${JSON.stringify(data)}`);
  return `${lines.join("\n")}\n\n`;
}
