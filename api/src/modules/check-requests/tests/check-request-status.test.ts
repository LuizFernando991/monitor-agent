import { describe, expect, it } from "vitest";
import { resolveCheckRequestStatus } from "../helpers/check-request-status.js";

const NOW = new Date("2026-12-08T12:00:00.000Z");
const secondsAgo = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);

describe("resolveCheckRequestStatus", () => {
  it("pedido pendente dentro dos 60s continua pendente", () => {
    expect(resolveCheckRequestStatus("pending", secondsAgo(60), NOW)).toBe("pending");
  });

  it("pedido pendente há mais de 60s aparece como expirado", () => {
    expect(resolveCheckRequestStatus("pending", secondsAgo(61), NOW)).toBe("expired");
  });

  it("pedido concluído continua concluído mesmo antigo", () => {
    expect(resolveCheckRequestStatus("done", secondsAgo(3600), NOW)).toBe("done");
  });

  it("pedido já marcado como expirado continua expirado", () => {
    expect(resolveCheckRequestStatus("expired", secondsAgo(1), NOW)).toBe("expired");
  });
});
