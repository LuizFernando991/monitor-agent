const DEFAULT_EVENT_TIMEOUT_MS = 3000;

function parseEventBlock(block: string) {
  let event = "message";
  let id: string | null = null;
  const dataLines: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith(":")) continue;
    const separator = line.indexOf(":");
    const field = separator === -1 ? line : line.slice(0, separator);
    const value = separator === -1 ? "" : line.slice(separator + 1).replace(/^ /, "");
    if (field === "event") event = value;
    if (field === "id") id = value;
    if (field === "data") dataLines.push(value);
  }
  if (dataLines.length === 0) return null;
  return { event, id, data: JSON.parse(dataLines.join("\n")) };
}

export async function openEventStream(url: string, headers: Record<string, string>) {
  const controller = new AbortController();
  const response = await fetch(url, { headers, signal: controller.signal });
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";

  async function nextEvent(timeoutMs = DEFAULT_EVENT_TIMEOUT_MS) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const separator = buffer.indexOf("\n\n");
      if (separator !== -1) {
        const block = buffer.slice(0, separator);
        buffer = buffer.slice(separator + 2);
        const event = parseEventBlock(block);
        if (event) return event;
        continue;
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("Nenhum evento SSE recebido no prazo");
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Nenhum evento SSE recebido no prazo")), remaining),
      );
      const chunk = await Promise.race([reader.read(), timeout]);
      if (chunk.done) throw new Error("Stream SSE encerrado");
      buffer += chunk.value;
    }
  }

  return { response, nextEvent, close: () => controller.abort() };
}
