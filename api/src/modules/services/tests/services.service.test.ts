import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { type Agent, type CheckResult, Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../infra/database/prisma.js";
import { AppError, NotFoundError, ValidationError } from "../../../shared/errors.js";
import {
  createService,
  deleteService,
  getServiceHistory,
  listServices,
  updateService,
} from "../services.service.js";
import type { ServiceWithRelations } from "../types/services.types.js";

vi.mock("../../../infra/database/prisma.js", () => ({
  prisma: {
    agent: { findUnique: vi.fn() },
    service: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn(), delete: vi.fn() },
    checkResult: { findMany: vi.fn() },
  },
}));

const findAgentById = prisma.agent.findUnique as unknown as Mock;
const findFirstService = prisma.service.findFirst as unknown as Mock;
const findManyServices = prisma.service.findMany as unknown as Mock;
const createServiceInDb = prisma.service.create as unknown as Mock;
const updateManyServices = prisma.service.updateMany as unknown as Mock;
const hardDeleteService = prisma.service.delete as unknown as Mock;
const findManyCheckResults = prisma.checkResult.findMany as unknown as Mock;

const NOW = new Date("2026-12-08T12:00:00.000Z");
const SECONDS_AGO = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);

const expectedInclude = {
  agent: true,
  results: { orderBy: { checkedAt: "desc" }, take: 1 },
};

function buildAgent(overrides: Partial<Agent> = {}): Agent {
  return {
    id: 1,
    name: "lab-agent-01",
    tokenHash: "hash",
    lastSeenAt: SECONDS_AGO(5),
    createdAt: SECONDS_AGO(3600),
    ...overrides,
  };
}

function buildCheckResult(overrides: Partial<CheckResult> = {}): CheckResult {
  return {
    id: 10,
    serviceId: 1,
    checkedAt: SECONDS_AGO(10),
    receivedAt: SECONDS_AGO(10),
    available: true,
    latencyMs: 3,
    error: null,
    ...overrides,
  };
}

function buildService(overrides: Partial<ServiceWithRelations> = {}): ServiceWithRelations {
  return {
    id: 1,
    name: "Web local",
    host: "localhost",
    port: 9001,
    agentId: 1,
    intervalSeconds: 15,
    paused: false,
    deletedAt: null,
    createdAt: SECONDS_AGO(600),
    updatedAt: SECONDS_AGO(60),
    agent: buildAgent(),
    results: [],
    ...overrides,
  };
}

function prismaKnownError(code: string) {
  return new Prisma.PrismaClientKnownRequestError(`erro ${code}`, { code, clientVersion: "7.10.1" });
}

async function expectServiceNotFound(promise: Promise<unknown>) {
  await expect(promise).rejects.toBeInstanceOf(NotFoundError);
  await expect(promise).rejects.toMatchObject({
    statusCode: 404,
    code: "NOT_FOUND",
    message: "Serviço não encontrado",
  });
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

describe("listServices", () => {
  describe("sucesso", () => {
    it("busca só serviços não excluídos, com agente e última coleta, ordenados por id", async () => {
      findManyServices.mockResolvedValue([]);

      await listServices();

      expect(findManyServices).toHaveBeenCalledWith({
        where: { deletedAt: null },
        include: expectedInclude,
        orderBy: { id: "asc" },
      });
    });

    it("retorna lista vazia quando não há serviços", async () => {
      findManyServices.mockResolvedValue([]);

      await expect(listServices()).resolves.toEqual([]);
    });

    it("converte cada serviço para o formato da API, com a última coleta", async () => {
      const lastResult = buildCheckResult({ available: true, latencyMs: 4 });
      findManyServices.mockResolvedValue([buildService({ results: [lastResult] })]);

      const [service] = await listServices();

      expect(service).toEqual({
        id: 1,
        name: "Web local",
        host: "localhost",
        port: 9001,
        interval_seconds: 15,
        paused: false,
        collection_state: "active",
        availability: "online",
        agent: { id: 1, name: "lab-agent-01", status: "running" },
        last_check: {
          id: 10,
          checked_at: lastResult.checkedAt,
          received_at: lastResult.receivedAt,
          available: true,
          latency_ms: 4,
          error: null,
        },
        created_at: SECONDS_AGO(600),
        updated_at: SECONDS_AGO(60),
      });
    });

    it("mostra serviço pausado como pausado, mesmo com a última coleta offline", async () => {
      findManyServices.mockResolvedValue([
        buildService({ paused: true, results: [buildCheckResult({ available: false })] }),
      ]);

      const [service] = await listServices();

      expect(service).toMatchObject({ collection_state: "paused", availability: "paused" });
    });

    it("não mostra o último online como atual quando o agente parou", async () => {
      findManyServices.mockResolvedValue([
        buildService({
          agent: buildAgent({ lastSeenAt: SECONDS_AGO(60) }),
          results: [buildCheckResult({ available: true })],
        }),
      ]);

      const [service] = await listServices();

      expect(service).toMatchObject({ availability: "agent_stopped", agent: { status: "stopped" } });
    });
  });

  describe("erros", () => {
    it("repassa erros do banco sem convertê-los", async () => {
      const connectionError = new Error("connect ECONNREFUSED 127.0.0.1:5432");
      findManyServices.mockRejectedValue(connectionError);

      await expectPassedThrough(listServices(), connectionError);
    });
  });
});

describe("createService", () => {
  const input = {
    name: "Web local",
    host: "localhost",
    port: 9001,
    agent_id: 1,
    interval_seconds: 15,
  };

  describe("sucesso", () => {
    beforeEach(() => {
      findAgentById.mockResolvedValue({ id: 1 });
      createServiceInDb.mockResolvedValue(buildService());
    });

    it("confere se o agente existe antes de criar", async () => {
      await createService(input);

      expect(findAgentById).toHaveBeenCalledWith({ where: { id: 1 }, select: { id: true } });
    });

    it("grava os campos convertidos para o modelo do Prisma", async () => {
      await createService(input);

      expect(createServiceInDb).toHaveBeenCalledWith({
        data: { name: "Web local", host: "localhost", port: 9001, agentId: 1, intervalSeconds: 15 },
        include: expectedInclude,
      });
    });

    it("retorna o serviço criado como ativo e sem coleta ainda", async () => {
      const service = await createService(input);

      expect(service).toMatchObject({
        id: 1,
        interval_seconds: 15,
        paused: false,
        collection_state: "active",
        availability: "unknown",
        last_check: null,
      });
    });
  });

  describe("erros", () => {
    it("lança ValidationError (400) apontando agent_id quando o agente não existe", async () => {
      findAgentById.mockResolvedValue(null);

      const promise = createService({ ...input, agent_id: 99 });

      await expect(promise).rejects.toBeInstanceOf(ValidationError);
      await expect(promise).rejects.toMatchObject({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        details: { formErrors: [], fieldErrors: { agent_id: ["Agente não encontrado"] } },
      });
    });

    it("não tenta criar o serviço quando o agente não existe", async () => {
      findAgentById.mockResolvedValue(null);

      await createService({ ...input, agent_id: 99 }).catch(() => {});

      expect(createServiceInDb).not.toHaveBeenCalled();
    });

    it("repassa erro conhecido do Prisma na criação sem convertê-lo", async () => {
      findAgentById.mockResolvedValue({ id: 1 });
      const foreignKeyError = prismaKnownError("P2003");
      createServiceInDb.mockRejectedValue(foreignKeyError);

      await expectPassedThrough(createService(input), foreignKeyError);
    });

    it("repassa erro inesperado na busca do agente sem convertê-lo", async () => {
      const connectionError = new Error("connect ECONNREFUSED 127.0.0.1:5432");
      findAgentById.mockRejectedValue(connectionError);

      await expectPassedThrough(createService(input), connectionError);
    });
  });
});

describe("updateService", () => {
  describe("sucesso", () => {
    it("atualiza só serviços não excluídos, na mesma query", async () => {
      updateManyServices.mockResolvedValue({ count: 1 });
      findFirstService.mockResolvedValue(buildService({ intervalSeconds: 30 }));

      await updateService(1, { interval_seconds: 30 });

      expect(updateManyServices).toHaveBeenCalledWith({
        where: { id: 1, deletedAt: null },
        data: { intervalSeconds: 30, paused: undefined },
      });
    });

    it("retorna o serviço com o intervalo novo", async () => {
      updateManyServices.mockResolvedValue({ count: 1 });
      findFirstService.mockResolvedValue(buildService({ intervalSeconds: 30 }));

      const service = await updateService(1, { interval_seconds: 30 });

      expect(service).toMatchObject({ id: 1, interval_seconds: 30 });
    });

    it("pausa sem mexer no intervalo e passa a mostrar o serviço como pausado", async () => {
      updateManyServices.mockResolvedValue({ count: 1 });
      findFirstService.mockResolvedValue(buildService({ paused: true }));

      const service = await updateService(1, { paused: true });

      expect(updateManyServices).toHaveBeenCalledWith({
        where: { id: 1, deletedAt: null },
        data: { intervalSeconds: undefined, paused: true },
      });
      expect(service).toMatchObject({ paused: true, collection_state: "paused", availability: "paused" });
    });

    it("busca o serviço atualizado ignorando excluídos", async () => {
      updateManyServices.mockResolvedValue({ count: 1 });
      findFirstService.mockResolvedValue(buildService());

      await updateService(1, { paused: false });

      expect(findFirstService).toHaveBeenCalledWith({
        where: { id: 1, deletedAt: null },
        include: expectedInclude,
      });
    });
  });

  describe("erros", () => {
    it("lança NotFoundError (404) quando o serviço não existe ou foi excluído", async () => {
      updateManyServices.mockResolvedValue({ count: 0 });

      await expectServiceNotFound(updateService(999, { paused: true }));
    });

    it("não busca o serviço quando nada foi atualizado", async () => {
      updateManyServices.mockResolvedValue({ count: 0 });

      await updateService(999, { paused: true }).catch(() => {});

      expect(findFirstService).not.toHaveBeenCalled();
    });

    it("lança NotFoundError (404) quando o serviço é excluído entre a atualização e a leitura", async () => {
      updateManyServices.mockResolvedValue({ count: 1 });
      findFirstService.mockResolvedValue(null);

      await expectServiceNotFound(updateService(1, { paused: true }));
    });

    it("repassa erros do banco sem convertê-los", async () => {
      const connectionError = new Error("connect ECONNREFUSED 127.0.0.1:5432");
      updateManyServices.mockRejectedValue(connectionError);

      await expectPassedThrough(updateService(1, { paused: true }), connectionError);
    });
  });
});

describe("deleteService", () => {
  describe("sucesso", () => {
    it("faz soft delete: marca deleted_at com o horário atual em vez de apagar a linha", async () => {
      updateManyServices.mockResolvedValue({ count: 1 });

      await expect(deleteService(1)).resolves.toBeUndefined();

      expect(updateManyServices).toHaveBeenCalledWith({
        where: { id: 1, deletedAt: null },
        data: { deletedAt: NOW },
      });
      expect(hardDeleteService).not.toHaveBeenCalled();
    });
  });

  describe("erros", () => {
    it("lança NotFoundError (404) quando o serviço não existe", async () => {
      updateManyServices.mockResolvedValue({ count: 0 });

      await expectServiceNotFound(deleteService(999));
    });

    it("lança NotFoundError (404) ao excluir um serviço já excluído", async () => {
      updateManyServices.mockResolvedValue({ count: 0 });

      await expectServiceNotFound(deleteService(1));

      expect(updateManyServices).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 1, deletedAt: null } }),
      );
    });

    it("repassa erros do banco sem convertê-los", async () => {
      const connectionError = new Error("connect ECONNREFUSED 127.0.0.1:5432");
      updateManyServices.mockRejectedValue(connectionError);

      await expectPassedThrough(deleteService(1), connectionError);
    });
  });
});

describe("getServiceHistory", () => {
  describe("sucesso", () => {
    it("busca as coletas do serviço da mais recente para a mais antiga, respeitando o limite", async () => {
      findFirstService.mockResolvedValue(buildService());
      findManyCheckResults.mockResolvedValue([]);

      await getServiceHistory(1, 20);

      expect(findManyCheckResults).toHaveBeenCalledWith({
        where: { serviceId: 1 },
        orderBy: { checkedAt: "desc" },
        take: 20,
      });
    });

    it("retorna o id do serviço e as coletas no formato da API", async () => {
      const online = buildCheckResult({ id: 2, available: true, latencyMs: 3 });
      const offline = buildCheckResult({ id: 1, available: false, latencyMs: null, error: "timeout" });
      findFirstService.mockResolvedValue(buildService());
      findManyCheckResults.mockResolvedValue([online, offline]);

      const history = await getServiceHistory(1, 50);

      expect(history).toEqual({
        service_id: 1,
        results: [
          {
            id: 2,
            checked_at: online.checkedAt,
            received_at: online.receivedAt,
            available: true,
            latency_ms: 3,
            error: null,
          },
          {
            id: 1,
            checked_at: offline.checkedAt,
            received_at: offline.receivedAt,
            available: false,
            latency_ms: null,
            error: "timeout",
          },
        ],
      });
    });

    it("retorna lista vazia para serviço ainda sem coletas", async () => {
      findFirstService.mockResolvedValue(buildService());
      findManyCheckResults.mockResolvedValue([]);

      await expect(getServiceHistory(1, 50)).resolves.toEqual({ service_id: 1, results: [] });
    });
  });

  describe("erros", () => {
    it("lança NotFoundError (404) quando o serviço não existe ou foi excluído", async () => {
      findFirstService.mockResolvedValue(null);

      await expectServiceNotFound(getServiceHistory(999, 50));
    });

    it("não busca coletas quando o serviço não existe", async () => {
      findFirstService.mockResolvedValue(null);

      await getServiceHistory(999, 50).catch(() => {});

      expect(findManyCheckResults).not.toHaveBeenCalled();
    });

    it("repassa erros do banco sem convertê-los", async () => {
      findFirstService.mockResolvedValue(buildService());
      const connectionError = new Error("connect ECONNREFUSED 127.0.0.1:5432");
      findManyCheckResults.mockRejectedValue(connectionError);

      await expectPassedThrough(getServiceHistory(1, 50), connectionError);
    });
  });
});
