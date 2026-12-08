import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../infra/database/prisma.js";
import { publishAgentEvent } from "../../../infra/events/agent-events.js";
import { AppError, ConflictError, NotFoundError } from "../../../shared/errors.js";
import { getCheckRequest, requestManualCheck } from "../check-requests.service.js";

vi.mock("../../../infra/database/prisma.js", () => ({
  prisma: {
    service: { findFirst: vi.fn() },
    checkRequest: { updateMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), findUnique: vi.fn() },
  },
}));

vi.mock("../../../infra/events/agent-events.js", () => ({
  publishAgentEvent: vi.fn(),
}));

const findFirstService = prisma.service.findFirst as unknown as Mock;
const expireStaleRequests = prisma.checkRequest.updateMany as unknown as Mock;
const findPendingRequest = prisma.checkRequest.findFirst as unknown as Mock;
const createCheckRequest = prisma.checkRequest.create as unknown as Mock;
const findCheckRequestById = prisma.checkRequest.findUnique as unknown as Mock;
const publishEvent = publishAgentEvent as unknown as Mock;

const NOW = new Date("2026-12-08T12:00:00.000Z");
const secondsAgo = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);
const CONNECTION_ERROR = new Error("connect ECONNREFUSED 127.0.0.1:5432");

function prismaKnownError(code: string) {
  return new Prisma.PrismaClientKnownRequestError(`erro ${code}`, { code, clientVersion: "7.10.1" });
}

function serviceWithAgent(overrides: Partial<{ paused: boolean; lastSeenAt: Date | null }> = {}) {
  return {
    id: 8,
    name: "web",
    host: "localhost",
    port: 9001,
    agentId: 3,
    intervalSeconds: 15,
    paused: overrides.paused ?? false,
    deletedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    agent: { id: 3, name: "lab", tokenHash: "hash", lastSeenAt: overrides.lastSeenAt ?? secondsAgo(2), createdAt: NOW },
  };
}

function storedRequest(overrides: Record<string, unknown> = {}) {
  return {
    id: 30,
    serviceId: 8,
    status: "pending",
    requestedAt: NOW,
    completedAt: null,
    checkResultId: null,
    checkResult: null,
    ...overrides,
  };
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

describe("requestManualCheck", () => {
  describe("sucesso", () => {
    beforeEach(() => {
      findFirstService.mockResolvedValue(serviceWithAgent());
      expireStaleRequests.mockResolvedValue({ count: 0 });
      findPendingRequest.mockResolvedValue(null);
      createCheckRequest.mockResolvedValue(storedRequest());
    });

    it("busca o serviço ativo com o agente", async () => {
      await requestManualCheck(8);

      expect(findFirstService).toHaveBeenCalledWith({ where: { id: 8, deletedAt: null }, include: { agent: true } });
    });

    it("marca como expirados os pedidos pendentes há mais de 60s antes de procurar um aberto", async () => {
      await requestManualCheck(8);

      expect(expireStaleRequests).toHaveBeenCalledWith({
        where: { serviceId: 8, status: "pending", requestedAt: { lt: secondsAgo(60) } },
        data: { status: "expired" },
      });
    });

    it("cria o pedido, avisa o agente dono do serviço e devolve created: true", async () => {
      const outcome = await requestManualCheck(8);

      expect(createCheckRequest).toHaveBeenCalledWith({ data: { serviceId: 8 }, include: { checkResult: true } });
      expect(publishEvent).toHaveBeenCalledWith(3, {
        type: "check-request",
        id: "30",
        data: { request_id: 30, service: { id: 8, name: "web", host: "localhost", port: 9001, interval_seconds: 15 } },
      });
      expect(outcome).toEqual({
        created: true,
        request: { id: 30, service_id: 8, status: "pending", requested_at: NOW, completed_at: null, result: null },
      });
    });

    it("devolve o pedido já aberto sem criar outro nem avisar o agente de novo", async () => {
      findPendingRequest.mockResolvedValue(storedRequest({ id: 29, requestedAt: secondsAgo(10) }));

      const outcome = await requestManualCheck(8);

      expect(outcome).toMatchObject({ created: false, request: { id: 29, status: "pending" } });
      expect(createCheckRequest).not.toHaveBeenCalled();
      expect(publishEvent).not.toHaveBeenCalled();
    });

    it("devolve o pedido criado por um clique concorrente quando o índice único recusa o segundo", async () => {
      createCheckRequest.mockRejectedValue(prismaKnownError("P2002"));
      findPendingRequest.mockResolvedValueOnce(null).mockResolvedValueOnce(storedRequest({ id: 31 }));

      const outcome = await requestManualCheck(8);

      expect(outcome).toMatchObject({ created: false, request: { id: 31 } });
      expect(publishEvent).not.toHaveBeenCalled();
    });
  });

  describe("erros", () => {
    it("lança NotFoundError (404) quando o serviço não existe ou foi excluído", async () => {
      findFirstService.mockResolvedValue(null);

      const promise = requestManualCheck(8);

      await expect(promise).rejects.toBeInstanceOf(NotFoundError);
      await expect(promise).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND", message: "Serviço não encontrado" });
    });

    it("lança ConflictError (409) quando o serviço está pausado", async () => {
      findFirstService.mockResolvedValue(serviceWithAgent({ paused: true }));

      const promise = requestManualCheck(8);

      await expect(promise).rejects.toBeInstanceOf(ConflictError);
      await expect(promise).rejects.toMatchObject({
        statusCode: 409,
        code: "CONFLICT",
        message: "Serviço pausado: retome a coleta para verificar agora",
      });
      expect(createCheckRequest).not.toHaveBeenCalled();
    });

    it("lança ConflictError (409) quando o agente está parado", async () => {
      findFirstService.mockResolvedValue(serviceWithAgent({ lastSeenAt: secondsAgo(16) }));

      const promise = requestManualCheck(8);

      await expect(promise).rejects.toBeInstanceOf(ConflictError);
      await expect(promise).rejects.toMatchObject({
        statusCode: 409,
        code: "CONFLICT",
        message: "Agente parado: não há quem execute a verificação",
      });
      expect(createCheckRequest).not.toHaveBeenCalled();
    });

    it("lança ConflictError (409) quando o agente nunca se conectou", async () => {
      const neverSeen = serviceWithAgent();
      neverSeen.agent.lastSeenAt = null as unknown as Date;
      findFirstService.mockResolvedValue(neverSeen);

      await expect(requestManualCheck(8)).rejects.toBeInstanceOf(ConflictError);
    });

    it("repassa o erro de unicidade se o pedido concorrente não for encontrado", async () => {
      findFirstService.mockResolvedValue(serviceWithAgent());
      findPendingRequest.mockResolvedValue(null);
      const uniqueError = prismaKnownError("P2002");
      createCheckRequest.mockRejectedValue(uniqueError);

      await expectPassedThrough(requestManualCheck(8), uniqueError);
    });

    it("repassa outros erros do banco sem convertê-los e sem avisar o agente", async () => {
      findFirstService.mockResolvedValue(serviceWithAgent());
      findPendingRequest.mockResolvedValue(null);
      createCheckRequest.mockRejectedValue(CONNECTION_ERROR);

      await expectPassedThrough(requestManualCheck(8), CONNECTION_ERROR);
      expect(publishEvent).not.toHaveBeenCalled();
    });
  });
});

describe("getCheckRequest", () => {
  describe("sucesso", () => {
    it("busca o pedido com o resultado", async () => {
      findCheckRequestById.mockResolvedValue(storedRequest());

      await getCheckRequest(30);

      expect(findCheckRequestById).toHaveBeenCalledWith({ where: { id: 30 }, include: { checkResult: true } });
    });

    it("devolve o pedido concluído com o resultado da coleta", async () => {
      const checkResult = {
        id: 9,
        serviceId: 8,
        checkedAt: secondsAgo(1),
        receivedAt: NOW,
        available: false,
        latencyMs: null,
        error: "Conexão recusada",
      };
      findCheckRequestById.mockResolvedValue(
        storedRequest({ status: "done", completedAt: NOW, checkResultId: 9, checkResult }),
      );

      await expect(getCheckRequest(30)).resolves.toEqual({
        id: 30,
        service_id: 8,
        status: "done",
        requested_at: NOW,
        completed_at: NOW,
        result: {
          id: 9,
          checked_at: secondsAgo(1),
          received_at: NOW,
          available: false,
          latency_ms: null,
          error: "Conexão recusada",
        },
      });
    });

    it("mostra como expirado o pedido pendente há mais de 60s", async () => {
      findCheckRequestById.mockResolvedValue(storedRequest({ requestedAt: secondsAgo(61) }));

      await expect(getCheckRequest(30)).resolves.toMatchObject({ status: "expired", result: null });
    });
  });

  describe("erros", () => {
    it("lança NotFoundError (404) quando o pedido não existe", async () => {
      findCheckRequestById.mockResolvedValue(null);

      const promise = getCheckRequest(30);

      await expect(promise).rejects.toBeInstanceOf(NotFoundError);
      await expect(promise).rejects.toMatchObject({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Pedido de verificação não encontrado",
      });
    });

    it("repassa erros do banco sem convertê-los", async () => {
      findCheckRequestById.mockRejectedValue(CONNECTION_ERROR);

      await expectPassedThrough(getCheckRequest(30), CONNECTION_ERROR);
    });
  });
});
