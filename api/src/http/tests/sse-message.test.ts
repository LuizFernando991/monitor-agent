import { describe, expect, it } from "vitest";
import { formatSseMessage } from "../sse-message.js";

describe("formatSseMessage", () => {
  it("escreve evento, id e dados em JSON terminando com linha em branco", () => {
    expect(formatSseMessage({ event: "check-request", id: "7", data: { request_id: 7 } })).toBe(
      'event: check-request\nid: 7\ndata: {"request_id":7}\n\n',
    );
  });

  it("omite o id quando não é informado", () => {
    expect(formatSseMessage({ event: "ping", data: null })).toBe("event: ping\ndata: null\n\n");
  });

  it("mantém os dados numa linha só mesmo com quebras de linha no conteúdo", () => {
    const message = formatSseMessage({ event: "x", data: { error: "linha 1\nlinha 2" } });

    expect(message.split("\n").filter((line) => line.startsWith("data:"))).toHaveLength(1);
  });
});
