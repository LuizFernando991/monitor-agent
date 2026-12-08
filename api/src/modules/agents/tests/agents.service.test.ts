import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { type Agent, Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../infra/database/prisma.js";
import { AppError, ConflictError } from "../../../shared/errors.js";
import { hashAgentToken } from "../../../shared/security/token.js";
import { createAgent } from "../agents.service.js";

vi.mock("../../../infra/database/prisma.js", () => ({
  prisma: { agent: { create: vi.fn(), findMany: vi.fn() } },
}));

const createAgentInDb = prisma.agent.create as unknown as Mock;

function buildAgent(overrides: Partial<Agent> = {}): Agent {
  return {
    id: 1,
    name: "lab-agent-01",
    tokenHash: "hash",
    lastSeenAt: null,
    createdAt: new Date("2026-12-08T12:00:00.000Z"),
    ...overrides,
  };
}

function prismaKnownError(code: string) {
  return new Prisma.PrismaClientKnownRequestError(`erro ${code}`, { code, clientVersion: "7.10.1" });
}

describe("createAgent", () => {
  beforeEach(() => {
    createAgentInDb.mockReset();
    createAgentInDb.mockImplementation(async ({ data }: { data: { name: string; tokenHash: string } }) =>
      buildAgent({ name: data.name, tokenHash: data.tokenHash }),
    );
  });

  describe("sucesso", () => {
    it("retorna os dados públicos do agente e o token", async () => {
      const result = await createAgent({ name: "lab-agent-01" });

      expect(result).toEqual({
        id: 1,
        name: "lab-agent-01",
        status: "stopped",
        last_seen_at: null,
        created_at: new Date("2026-12-08T12:00:00.000Z"),
        token: expect.any(String),
      });
    });

    it("gera um token base64url de 32 bytes", async () => {
      const { token } = await createAgent({ name: "lab-agent-01" });

      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it("grava no banco só o sha256 do token, nunca o token", async () => {
      const { token } = await createAgent({ name: "lab-agent-01" });

      expect(createAgentInDb).toHaveBeenCalledOnce();
      const { data } = createAgentInDb.mock.calls[0]![0];
      expect(data).toEqual({ name: "lab-agent-01", tokenHash: hashAgentToken(token) });
      expect(JSON.stringify(data)).not.toContain(token);
    });

    it("não expõe o hash do token na resposta", async () => {
      const result = await createAgent({ name: "lab-agent-01" });

      expect(result).not.toHaveProperty("tokenHash");
      expect(result).not.toHaveProperty("token_hash");
    });

    it("gera um token diferente a cada agente", async () => {
      const first = await createAgent({ name: "lab-agent-01" });
      const second = await createAgent({ name: "lab-agent-02" });

      expect(first.token).not.toBe(second.token);
    });
  });

  describe("erros", () => {
    it("lança ConflictError (409) quando o nome já existe", async () => {
      createAgentInDb.mockRejectedValueOnce(prismaKnownError("P2002"));

      const promise = createAgent({ name: "lab-agent-01" });

      await expect(promise).rejects.toBeInstanceOf(ConflictError);
      await expect(promise).rejects.toMatchObject({
        statusCode: 409,
        code: "CONFLICT",
        message: 'Já existe um agente com o nome "lab-agent-01"',
      });
    });

    it("repassa outros erros conhecidos do Prisma sem convertê-los em 409", async () => {
      const foreignKeyError = prismaKnownError("P2003");
      createAgentInDb.mockRejectedValueOnce(foreignKeyError);

      const promise = createAgent({ name: "lab-agent-01" });

      await expect(promise).rejects.toBe(foreignKeyError);
      await expect(promise).rejects.not.toBeInstanceOf(AppError);
    });

    it("repassa erros inesperados (ex.: banco fora do ar) para virarem 500", async () => {
      const connectionError = new Error("connect ECONNREFUSED 127.0.0.1:5432");
      createAgentInDb.mockRejectedValueOnce(connectionError);

      const promise = createAgent({ name: "lab-agent-01" });

      await expect(promise).rejects.toBe(connectionError);
      await expect(promise).rejects.not.toBeInstanceOf(AppError);
    });
  });
});
