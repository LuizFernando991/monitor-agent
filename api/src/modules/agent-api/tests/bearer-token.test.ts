import { describe, expect, it } from "vitest";
import { extractBearerToken } from "../helpers/bearer-token.js";

const TOKEN = "WL6pjeFJIXIA8Ewf-lfBN-4-1CNGxS2Z9RMgzYF8P3s";

describe("extractBearerToken", () => {
  it("extrai o token de um header Bearer válido", () => {
    expect(extractBearerToken(`Bearer ${TOKEN}`)).toBe(TOKEN);
  });

  it("aceita o esquema em qualquer caixa e espaços extras", () => {
    expect(extractBearerToken(`  bearer   ${TOKEN}  `)).toBe(TOKEN);
  });

  it.each([
    ["header ausente", undefined],
    ["header vazio", ""],
    ["só o esquema", "Bearer"],
    ["esquema Basic", `Basic ${TOKEN}`],
    ["token sem esquema", TOKEN],
    ["token curto demais", "Bearer abc"],
    ["token com caracteres fora de base64url", "Bearer abc';DROP TABLE agents;--aaaaaaaaaaa"],
    ["dois tokens", `Bearer ${TOKEN} ${TOKEN}`],
  ])("retorna null para %s", (_case, header) => {
    expect(extractBearerToken(header)).toBeNull();
  });
});
