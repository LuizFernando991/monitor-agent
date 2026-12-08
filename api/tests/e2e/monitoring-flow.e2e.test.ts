import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { prisma } from "../../src/infra/database/prisma.js";
import { assertIsTestDatabase } from "./e2e-database-url.js";

let app: FastifyInstance;

async function resetDatabase() {
  assertIsTestDatabase(process.env.DATABASE_URL ?? "");
  await prisma.$executeRaw`TRUNCATE check_results, services, agents RESTART IDENTITY CASCADE`;
}

function secondsAgo(seconds: number): string {
  return new Date(Date.now() - seconds * 1000).toISOString();
}

function asAgent(token: string) {
  return { authorization: `Bearer ${token}` };
}

beforeAll(async () => {
  await resetDatabase();
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe("fluxo de monitoramento: agente → serviço → coletas → histórico", () => {
  let agentId: number;
  let agentToken: string;
  let serviceId: number;

  it("cadastra o agente e devolve o token uma única vez", async () => {
    const created = await app.inject({ method: "POST", url: "/api/agents", payload: { name: "e2e-agent" } });

    expect(created.statusCode).toBe(201);
    const agent = created.json();
    expect(agent).toMatchObject({ name: "e2e-agent", status: "stopped", last_seen_at: null });
    expect(agent.token).toEqual(expect.any(String));
    agentId = agent.id;
    agentToken = agent.token;

    const listed = await app.inject({ method: "GET", url: "/api/agents" });
    expect(listed.json()).toEqual([expect.not.objectContaining({ token: expect.anything() })]);
    expect(JSON.stringify(listed.json())).not.toContain(agentToken);
  });

  it("cadastra o serviço vinculado ao agente, ainda sem dados", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/services",
      payload: { name: "Banco", host: "127.0.0.1", port: 5432, agent_id: agentId, interval_seconds: 10 },
    });

    expect(created.statusCode).toBe(201);
    const service = created.json();
    expect(service).toMatchObject({
      name: "Banco",
      host: "127.0.0.1",
      port: 5432,
      interval_seconds: 10,
      paused: false,
      availability: "agent_stopped",
      agent: { id: agentId, name: "e2e-agent", status: "stopped" },
      last_check: null,
      recent_checks: [],
    });
    serviceId = service.id;
  });

  it("entrega a configuração ao agente autenticado e marca o agente como rodando", async () => {
    const config = await app.inject({ method: "GET", url: "/agent/services", headers: asAgent(agentToken) });

    expect(config.statusCode).toBe(200);
    expect(config.json()).toEqual([{ id: serviceId, name: "Banco", host: "127.0.0.1", port: 5432, interval_seconds: 10 }]);

    const agents = await app.inject({ method: "GET", url: "/api/agents" });
    expect(agents.json()[0]).toMatchObject({ id: agentId, status: "running", last_seen_at: expect.any(String) });
  });

  it("recebe as coletas enviadas pelo agente", async () => {
    const checks = [
      { service_id: serviceId, checked_at: secondsAgo(30), available: true, latency_ms: 4, error: null },
      { service_id: serviceId, checked_at: secondsAgo(20), available: false, latency_ms: null, error: "Conexão recusada" },
      { service_id: serviceId, checked_at: secondsAgo(10), available: true, latency_ms: 6, error: null },
    ];

    for (const check of checks) {
      const sent = await app.inject({ method: "POST", url: "/agent/results", headers: asAgent(agentToken), payload: check });
      expect(sent.statusCode).toBe(201);
      expect(sent.json()).toMatchObject({
        service_id: serviceId,
        checked_at: check.checked_at,
        available: check.available,
        latency_ms: check.latency_ms,
        error: check.error,
        received_at: expect.any(String),
      });
    }
  });

  it("exibe o histórico do serviço da coleta mais recente para a mais antiga", async () => {
    const history = await app.inject({ method: "GET", url: `/api/services/${serviceId}/history` });

    expect(history.statusCode).toBe(200);
    const body = history.json();
    expect(body.service_id).toBe(serviceId);
    expect(body.results.map((result: { available: boolean }) => result.available)).toEqual([true, false, true]);
    expect(body.results[1]).toMatchObject({ available: false, latency_ms: null, error: "Conexão recusada" });
    expect(body.results[0]).toMatchObject({ available: true, latency_ms: 6, error: null });

    const limited = await app.inject({ method: "GET", url: `/api/services/${serviceId}/history?limit=1` });
    expect(limited.json().results).toHaveLength(1);
    expect(limited.json().results[0].latency_ms).toBe(6);
  });

  it("mostra na listagem a disponibilidade atual e as coletas recentes em ordem cronológica", async () => {
    const list = await app.inject({ method: "GET", url: "/api/services" });

    expect(list.statusCode).toBe(200);
    const [service] = list.json();
    expect(service).toMatchObject({
      id: serviceId,
      availability: "online",
      collection_state: "active",
      agent: { id: agentId, status: "running" },
      last_check: { available: true, latency_ms: 6 },
    });
    expect(service.recent_checks.map((check: { latency_ms: number | null }) => check.latency_ms)).toEqual([4, null, 6]);
  });
});

describe("regras do agente no fluxo HTTP", () => {
  it("recusa o agente sem token ou com token inválido", async () => {
    const withoutToken = await app.inject({ method: "GET", url: "/agent/services" });
    const withInvalidToken = await app.inject({ method: "GET", url: "/agent/services", headers: asAgent("token-invalido") });

    expect(withoutToken.statusCode).toBe(401);
    expect(withInvalidToken.statusCode).toBe(401);
    expect(withInvalidToken.json()).toMatchObject({ error: { code: "UNAUTHORIZED" } });
  });

  it("não deixa um agente enviar coleta para serviço de outro agente", async () => {
    const owner = (await app.inject({ method: "POST", url: "/api/agents", payload: { name: "e2e-owner" } })).json();
    const intruder = (await app.inject({ method: "POST", url: "/api/agents", payload: { name: "e2e-intruder" } })).json();
    const service = (
      await app.inject({
        method: "POST",
        url: "/api/services",
        payload: { name: "Privado", host: "127.0.0.1", port: 6379, agent_id: owner.id },
      })
    ).json();

    const intruderConfig = await app.inject({ method: "GET", url: "/agent/services", headers: asAgent(intruder.token) });
    expect(intruderConfig.json()).toEqual([]);

    const sent = await app.inject({
      method: "POST",
      url: "/agent/results",
      headers: asAgent(intruder.token),
      payload: { service_id: service.id, checked_at: secondsAgo(1), available: true, latency_ms: 1 },
    });
    expect(sent.statusCode).toBe(404);
    expect(sent.json()).toMatchObject({ error: { code: "NOT_FOUND" } });

    const history = await app.inject({ method: "GET", url: `/api/services/${service.id}/history` });
    expect(history.json().results).toEqual([]);
  });

  it("descarta a coleta de serviço pausado e mostra o serviço como pausado, não offline", async () => {
    const agent = (await app.inject({ method: "POST", url: "/api/agents", payload: { name: "e2e-pause" } })).json();
    const service = (
      await app.inject({
        method: "POST",
        url: "/api/services",
        payload: { name: "Pausável", host: "127.0.0.1", port: 8080, agent_id: agent.id },
      })
    ).json();
    await app.inject({
      method: "POST",
      url: "/agent/results",
      headers: asAgent(agent.token),
      payload: { service_id: service.id, checked_at: secondsAgo(5), available: false, error: "Timeout após 3s" },
    });

    const paused = await app.inject({ method: "PATCH", url: `/api/services/${service.id}`, payload: { paused: true } });
    expect(paused.json()).toMatchObject({ paused: true, availability: "paused" });

    const config = await app.inject({ method: "GET", url: "/agent/services", headers: asAgent(agent.token) });
    expect(config.json()).toEqual([]);

    const sent = await app.inject({
      method: "POST",
      url: "/agent/results",
      headers: asAgent(agent.token),
      payload: { service_id: service.id, checked_at: secondsAgo(1), available: false, error: "Timeout após 3s" },
    });
    expect(sent.statusCode).toBe(409);

    const history = await app.inject({ method: "GET", url: `/api/services/${service.id}/history` });
    expect(history.json().results).toHaveLength(1);
  });
});
