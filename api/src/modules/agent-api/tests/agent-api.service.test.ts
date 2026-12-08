import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { type CheckResult, Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../infra/database/prisma.js";
import { AppError, ConflictError, NotFoundError, UnauthorizedError, ValidationError } from "../../../shared/errors.js";
import { hashAgentToken } from "../../../shared/security/token.js";
import {
  authenticateAgent,
  listAgentServices,
  listPendingCheckRequests,
  recordCheckResult,
} from "../agent-api.service.js";
import type { RecordCheckResultInput } from "../types/agent-api.types.js";

vi.mock("../../../infra/database/prisma.js", () => ({
  prisma: {
    agent: { update: vi.fn() },
    service: { findMany: vi.fn(), findFirst: vi.fn() },
    checkResult: { create: vi.fn() },
    checkRequest: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

const updateAgent = prisma.agent.update as unknown as Mock;
const findManyServices = prisma.service.findMany as unknown as Mock;
const findFirstService = prisma.service.findFirst as unknown as Mock;
const createCheckResult = prisma.checkResult.create as unknown as Mock;
const findManyCheckRequests = prisma.checkRequest.findMany as unknown as Mock;
const runTransaction = prisma.$transaction as unknown as Mock;

const NOW = new Date("2026-12-08T12:00:00.000Z");
const SECONDS_FROM_NOW = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);
const TOKEN = "WL6pjeFJIXIA8Ewf-lfBN-4-1CNGxS2Z9RMgzYF8P3s";
const CONNECTION_ERROR = new Error("connect ECONNREFUSED 127.0.0.1:5432");

function prismaKnownError(code: string) {
  return new Prisma.PrismaClientKnownRequestError(`erro ${code}`, { code, clientVersion: "7.10.1" });
}

async function expectPassedThrough(promise: Promise<unknown>, error: Error) {
  await expect(promise).rejects.toBe(error);
  await expect(promise).rejects.not.toBeInstanceOf(AppError);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.resetAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("authenticateAgent", () => {
  describe("sucesso", () => {
    it("busca o agente pelo hash do token e registra o heartbeat na mesma query", async () => {
      updateAgent.mockResolvedValue({ id: 1, name: "lab-agent-01" });

      await authenticateAgent(TOKEN);

      expect(updateAgent).toHaveBeenCalledWith({
        where: { tokenHash: hashAgentToken(TOKEN) },
        data: { lastSeenAt: NOW },
        select: { id: true, name: true },
      });
    });

    it("nunca usa o token puro na consulta", async () => {
      updateAgent.mockResolvedValue({ id: 1, name: "lab-agent-01" });

      await authenticateAgent(TOKEN);

      expect(JSON.stringify(updateAgent.mock.calls[0]![0])).not.toContain(TOKEN);
    });

    it("retorna só id e nome do agente", async () => {
      updateAgent.mockResolvedValue({ id: 1, name: "lab-agent-01" });

      await expect(authenticateAgent(TOKEN)).resolves.toEqual({ id: 1, name: "lab-agent-01" });
    });
  });

  describe("erros", () => {
    it("lança UnauthorizedError (401) quando nenhum agente tem esse token", async () => {
      updateAgent.mockRejectedValue(prismaKnownError("P2025"));

      const promise = authenticateAgent(TOKEN);

      await expect(promise).rejects.toBeInstanceOf(UnauthorizedError);
      await expect(promise).rejects.toMatchObject({
        statusCode: 401,
        code: "UNAUTHORIZED",
        message: "Credencial ausente ou inválida",
      });
    });

    it("repassa outros erros do Prisma sem convertê-los em 401", async () => {
      const otherError = prismaKnownError("P2002");
      updateAgent.mockRejectedValue(otherError);

      await expectPassedThrough(authenticateAgent(TOKEN), otherError);
    });

    it("repassa erro de conexão sem convertê-lo em 401", async () => {
      updateAgent.mockRejectedValue(CONNECTION_ERROR);

      await expectPassedThrough(authenticateAgent(TOKEN), CONNECTION_ERROR);
    });
  });
});

describe("listAgentServices", () => {
  describe("sucesso", () => {
    it("busca só serviços do agente, ativos e não excluídos", async () => {
      findManyServices.mockResolvedValue([]);

      await listAgentServices(1);

      expect(findManyServices).toHaveBeenCalledWith({
        where: { agentId: 1, deletedAt: null, paused: false },
        select: { id: true, name: true, host: true, port: true, intervalSeconds: true },
        orderBy: { id: "asc" },
      });
    });

    it("retorna a configuração de coleta no formato da API", async () => {
      findManyServices.mockResolvedValue([
        { id: 8, name: "ativo", host: "localhost", port: 9001, intervalSeconds: 5 },
      ]);

      await expect(listAgentServices(1)).resolves.toEqual([
        { id: 8, name: "ativo", host: "localhost", port: 9001, interval_seconds: 5 },
      ]);
    });

    it("retorna lista vazia quando o agente não tem serviços ativos", async () => {
      findManyServices.mockResolvedValue([]);

      await expect(listAgentServices(1)).resolves.toEqual([]);
    });
  });

  describe("erros", () => {
    it("repassa erros do banco sem convertê-los", async () => {
      findManyServices.mockRejectedValue(CONNECTION_ERROR);

      await expectPassedThrough(listAgentServices(1), CONNECTION_ERROR);
    });
  });
});

describe("recordCheckResult", () => {
  const input: RecordCheckResultInput = {
    service_id: 8,
    checked_at: SECONDS_FROM_NOW(-2),
    available: true,
    latency_ms: 3,
    error: null,
  };

  function activeService(overrides: Partial<{ paused: boolean; deletedAt: Date | null }> = {}) {
    return { id: 8, paused: false, deletedAt: null, ...overrides };
  }

  function storedResult(overrides: Partial<CheckResult> = {}): CheckResult {
    return {
      id: 4,
      serviceId: 8,
      checkedAt: input.checked_at,
      receivedAt: NOW,
      available: true,
      latencyMs: 3,
      error: null,
      ...overrides,
    };
  }

  describe("sucesso", () => {
    beforeEach(() => {
      findFirstService.mockResolvedValue(activeService());
      createCheckResult.mockResolvedValue(storedResult());
    });

    it("busca o serviço filtrando pelo agente autenticado", async () => {
      await recordCheckResult(1, input);

      expect(findFirstService).toHaveBeenCalledWith({
        where: { id: 8, agentId: 1 },
        select: { id: true, paused: true, deletedAt: true },
      });
    });

    it("grava a coleta com o horário informado pelo agente", async () => {
      await recordCheckResult(1, input);

      expect(createCheckResult).toHaveBeenCalledWith({
        data: { serviceId: 8, checkedAt: input.checked_at, available: true, latencyMs: 3, error: null },
      });
    });

    it("retorna a coleta gravada com o id do serviço", async () => {
      await expect(recordCheckResult(1, input)).resolves.toEqual({
        service_id: 8,
        id: 4,
        checked_at: input.checked_at,
        received_at: NOW,
        available: true,
        latency_ms: 3,
        error: null,
      });
    });

    it("aceita coleta offline com mensagem de erro (a verificação rodou, o serviço é que caiu)", async () => {
      createCheckResult.mockResolvedValue(storedResult({ available: false, latencyMs: null, error: "Connection refused" }));

      const result = await recordCheckResult(1, { ...input, available: false, latency_ms: null, error: "Connection refused" });

      expect(result).toMatchObject({ available: false, error: "Connection refused" });
    });

    it("tolera relógio do agente até 60s adiantado", async () => {
      await expect(recordCheckResult(1, { ...input, checked_at: SECONDS_FROM_NOW(60) })).resolves.toBeDefined();
    });

    it("aceita coletas antigas (reenvio depois de a API ficar fora)", async () => {
      await expect(recordCheckResult(1, { ...input, checked_at: SECONDS_FROM_NOW(-3600) })).resolves.toBeDefined();
    });
  });

  describe("erros", () => {
    it("lança ValidationError (400) apontando checked_at quando o horário está mais de 60s no futuro", async () => {
      const promise = recordCheckResult(1, { ...input, checked_at: SECONDS_FROM_NOW(61) });

      await expect(promise).rejects.toBeInstanceOf(ValidationError);
      await expect(promise).rejects.toMatchObject({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        details: { fieldErrors: { checked_at: ["Horário mais de 60s no futuro"] } },
      });
      expect(findFirstService).not.toHaveBeenCalled();
    });

    it("lança NotFoundError (404) quando o serviço não existe ou é de outro agente", async () => {
      findFirstService.mockResolvedValue(null);

      const promise = recordCheckResult(1, input);

      await expect(promise).rejects.toBeInstanceOf(NotFoundError);
      await expect(promise).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Serviço não encontrado",
      });
    });

    it("lança ConflictError (409) e descarta a coleta quando o serviço está pausado", async () => {
      findFirstService.mockResolvedValue(activeService({ paused: true }));

      const promise = recordCheckResult(1, input);

      await expect(promise).rejects.toBeInstanceOf(ConflictError);
      await expect(promise).rejects.toMatchObject({
        statusCode: 409,
        code: "CONFLICT",
        message: "Serviço pausado: resultado descartado",
      });
      expect(createCheckResult).not.toHaveBeenCalled();
    });

    it("lança ConflictError (409) e descarta a coleta quando o serviço foi excluído", async () => {
      findFirstService.mockResolvedValue(activeService({ deletedAt: SECONDS_FROM_NOW(-10) }));

      const promise = recordCheckResult(1, input);

      await expect(promise).rejects.toBeInstanceOf(ConflictError);
      await expect(promise).rejects.toMatchObject({
        statusCode: 409,
        code: "CONFLICT",
        message: "Serviço excluído: resultado descartado",
      });
      expect(createCheckResult).not.toHaveBeenCalled();
    });

    it("repassa erro do banco ao gravar sem convertê-lo", async () => {
      findFirstService.mockResolvedValue(activeService());
      createCheckResult.mockRejectedValue(CONNECTION_ERROR);

      await expectPassedThrough(recordCheckResult(1, input), CONNECTION_ERROR);
    });
  });
});

describe("recordCheckResult com pedido de verificação manual", () => {
  const manualInput: RecordCheckResultInput = {
    service_id: 8,
    checked_at: SECONDS_FROM_NOW(-1),
    available: true,
    latency_ms: 2,
    error: null,
    request_id: 30,
  };
  const transactionClient = {
    checkResult: { create: vi.fn() },
    checkRequest: { updateMany: vi.fn() },
  };
  const storedManualResult = {
    id: 9,
    serviceId: 8,
    checkedAt: manualInput.checked_at,
    receivedAt: NOW,
    available: true,
    latencyMs: 2,
    error: null,
  };

  beforeEach(() => {
    findFirstService.mockResolvedValue({ id: 8, paused: false, deletedAt: null });
    runTransaction.mockImplementation(async (callback: (client: typeof transactionClient) => unknown) =>
      callback(transactionClient),
    );
    transactionClient.checkResult.create.mockResolvedValue(storedManualResult);
    transactionClient.checkRequest.updateMany.mockResolvedValue({ count: 1 });
  });

  describe("sucesso", () => {
    it("grava a coleta e conclui o pedido na mesma transação", async () => {
      await recordCheckResult(1, manualInput);

      expect(runTransaction).toHaveBeenCalledTimes(1);
      expect(createCheckResult).not.toHaveBeenCalled();
      expect(transactionClient.checkResult.create).toHaveBeenCalledWith({
        data: { serviceId: 8, checkedAt: manualInput.checked_at, available: true, latencyMs: 2, error: null },
      });
      expect(transactionClient.checkRequest.updateMany).toHaveBeenCalledWith({
        where: { id: 30, serviceId: 8, status: "pending" },
        data: { status: "done", completedAt: NOW, checkResultId: 9 },
      });
    });

    it("só conclui pedido pendente do próprio serviço (pedido de outro serviço ou já concluído fica intacto)", async () => {
      transactionClient.checkRequest.updateMany.mockResolvedValue({ count: 0 });

      await expect(recordCheckResult(1, manualInput)).resolves.toMatchObject({ id: 9, service_id: 8 });
    });

    it("coleta sem request_id não abre transação", async () => {
      createCheckResult.mockResolvedValue(storedManualResult);
      const { request_id: _ignored, ...scheduledInput } = manualInput;

      await recordCheckResult(1, scheduledInput);

      expect(runTransaction).not.toHaveBeenCalled();
      expect(createCheckResult).toHaveBeenCalledTimes(1);
    });
  });

  describe("erros", () => {
    it("repassa erro do banco dentro da transação sem convertê-lo", async () => {
      transactionClient.checkRequest.updateMany.mockRejectedValue(CONNECTION_ERROR);

      await expectPassedThrough(recordCheckResult(1, manualInput), CONNECTION_ERROR);
    });

    it("não abre transação quando o serviço está pausado (409)", async () => {
      findFirstService.mockResolvedValue({ id: 8, paused: true, deletedAt: null });

      await expect(recordCheckResult(1, manualInput)).rejects.toBeInstanceOf(ConflictError);
      expect(runTransaction).not.toHaveBeenCalled();
    });
  });
});

describe("listPendingCheckRequests", () => {
  const service = {
    id: 8,
    name: "web",
    host: "localhost",
    port: 9001,
    agentId: 1,
    intervalSeconds: 15,
    paused: false,
    deletedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  };

  describe("sucesso", () => {
    it("busca só pedidos pendentes e dentro do prazo, de serviços ativos do agente", async () => {
      findManyCheckRequests.mockResolvedValue([]);

      await listPendingCheckRequests(1);

      expect(findManyCheckRequests).toHaveBeenCalledWith({
        where: {
          status: "pending",
          requestedAt: { gte: SECONDS_FROM_NOW(-60) },
          service: { agentId: 1, deletedAt: null, paused: false },
        },
        include: { service: true },
        orderBy: { id: "asc" },
      });
    });

    it("devolve cada pedido como evento com a configuração do serviço", async () => {
      findManyCheckRequests.mockResolvedValue([{ id: 30, serviceId: 8, service }]);

      await expect(listPendingCheckRequests(1)).resolves.toEqual([
        {
          type: "check-request",
          id: "30",
          data: {
            request_id: 30,
            service: { id: 8, name: "web", host: "localhost", port: 9001, interval_seconds: 15 },
          },
        },
      ]);
    });
  });

  describe("erros", () => {
    it("repassa erros do banco sem convertê-los", async () => {
      findManyCheckRequests.mockRejectedValue(CONNECTION_ERROR);

      await expectPassedThrough(listPendingCheckRequests(1), CONNECTION_ERROR);
    });
  });
});
