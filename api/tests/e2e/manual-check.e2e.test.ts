import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { prisma } from "../../src/infra/database/prisma.js";
import { resetDatabase } from "./e2e-database.js";
import { openEventStream } from "./sse-client.js";

let app: FastifyInstance;
let baseUrl: string;
const openStreams: Array<{ close: () => void }> = [];

function asAgent(token: string) {
  return { authorization: `Bearer ${token}` };
}

async function createRunningAgentWithService(name: string, port: number) {
  const agent = (await app.inject({ method: "POST", url: "/api/agents", payload: { name } })).json();
  const service = (
    await app.inject({
      method: "POST",
      url: "/api/services",
      payload: { name: `Serviço de ${name}`, host: "127.0.0.1", port, agent_id: agent.id },
    })
  ).json();
  await app.inject({ method: "GET", url: "/agent/services", headers: asAgent(agent.token) });
  return { agent, service };
}

async function connectAgent(token: string) {
  const stream = await openEventStream(`${baseUrl}/agent/events`, asAgent(token));
  openStreams.push(stream);
  return stream;
}

beforeAll(async () => {
  await resetDatabase();
  app = await buildApp();
  baseUrl = await app.listen({ port: 0, host: "127.0.0.1" });
});

afterAll(async () => {
  for (const stream of openStreams) stream.close();
  await app.close();
  await prisma.$disconnect();
});

describe("verificação manual: tela → API → agente (SSE) → resultado", () => {
  it("entrega o pedido ao agente na hora e conclui com o resultado enviado por ele", async () => {
    const { agent, service } = await createRunningAgentWithService("e2e-manual", 7001);
    const events = await connectAgent(agent.token);
    expect(events.response.status).toBe(200);
    expect(events.response.headers.get("content-type")).toContain("text/event-stream");

    const requested = await app.inject({ method: "POST", url: `/api/services/${service.id}/checks` });
    expect(requested.statusCode).toBe(202);
    const checkRequest = requested.json();
    expect(checkRequest).toMatchObject({ service_id: service.id, status: "pending", result: null });

    const event = await events.nextEvent();
    expect(event).toEqual({
      event: "check-request",
      id: String(checkRequest.id),
      data: {
        request_id: checkRequest.id,
        service: { id: service.id, name: service.name, host: "127.0.0.1", port: 7001, interval_seconds: 15 },
      },
    });

    const repeated = await app.inject({ method: "POST", url: `/api/services/${service.id}/checks` });
    expect(repeated.statusCode).toBe(200);
    expect(repeated.json().id).toBe(checkRequest.id);

    const sent = await app.inject({
      method: "POST",
      url: "/agent/results",
      headers: asAgent(agent.token),
      payload: {
        service_id: service.id,
        checked_at: new Date().toISOString(),
        available: false,
        error: "Conexão recusada",
        request_id: checkRequest.id,
      },
    });
    expect(sent.statusCode).toBe(201);

    const completed = await app.inject({ method: "GET", url: `/api/check-requests/${checkRequest.id}` });
    expect(completed.json()).toMatchObject({
      id: checkRequest.id,
      status: "done",
      completed_at: expect.any(String),
      result: { id: sent.json().id, available: false, error: "Conexão recusada" },
    });

    const history = await app.inject({ method: "GET", url: `/api/services/${service.id}/history` });
    expect(history.json().results.map((result: { id: number }) => result.id)).toEqual([sent.json().id]);
  });

  it("entrega ao conectar os pedidos feitos enquanto o agente estava sem o canal de eventos", async () => {
    const { agent, service } = await createRunningAgentWithService("e2e-reconnect", 7002);
    const checkRequest = (await app.inject({ method: "POST", url: `/api/services/${service.id}/checks` })).json();

    const events = await connectAgent(agent.token);

    expect(await events.nextEvent()).toMatchObject({ event: "check-request", data: { request_id: checkRequest.id } });
  });

  it("só entrega ao agente os pedidos dos serviços dele", async () => {
    const owner = await createRunningAgentWithService("e2e-owner", 7003);
    const other = await createRunningAgentWithService("e2e-other", 7004);
    const otherEvents = await connectAgent(other.agent.token);

    await app.inject({ method: "POST", url: `/api/services/${owner.service.id}/checks` });

    await expect(otherEvents.nextEvent(500)).rejects.toThrow("Nenhum evento SSE recebido no prazo");
  });

  it("recusa o canal de eventos sem token válido", async () => {
    const response = await fetch(`${baseUrl}/agent/events`, { headers: asAgent("token-invalido") });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "UNAUTHORIZED" } });
  });

  it("recusa verificação de serviço pausado, de agente parado e de serviço inexistente", async () => {
    const { service } = await createRunningAgentWithService("e2e-paused", 7005);
    await app.inject({ method: "PATCH", url: `/api/services/${service.id}`, payload: { paused: true } });
    const paused = await app.inject({ method: "POST", url: `/api/services/${service.id}/checks` });

    const stoppedAgent = (await app.inject({ method: "POST", url: "/api/agents", payload: { name: "e2e-stopped" } })).json();
    const stoppedService = (
      await app.inject({
        method: "POST",
        url: "/api/services",
        payload: { name: "Sem agente", host: "127.0.0.1", port: 7006, agent_id: stoppedAgent.id },
      })
    ).json();
    const stopped = await app.inject({ method: "POST", url: `/api/services/${stoppedService.id}/checks` });

    const missing = await app.inject({ method: "POST", url: "/api/services/999999/checks" });

    expect(paused.statusCode).toBe(409);
    expect(paused.json().error.message).toContain("pausado");
    expect(stopped.statusCode).toBe(409);
    expect(stopped.json().error.message).toContain("Agente parado");
    expect(missing.statusCode).toBe(404);
  });

  it("mostra como expirado o pedido sem resposta e aceita um pedido novo no lugar dele", async () => {
    const { service } = await createRunningAgentWithService("e2e-expired", 7007);
    const stale = (await app.inject({ method: "POST", url: `/api/services/${service.id}/checks` })).json();
    await prisma.checkRequest.update({
      where: { id: stale.id },
      data: { requestedAt: new Date(Date.now() - 61_000) },
    });

    const staleView = await app.inject({ method: "GET", url: `/api/check-requests/${stale.id}` });
    const renewed = await app.inject({ method: "POST", url: `/api/services/${service.id}/checks` });

    expect(staleView.json().status).toBe("expired");
    expect(renewed.statusCode).toBe(202);
    expect(renewed.json().id).not.toBe(stale.id);
  });

  it("encerra o servidor sem esperar os agentes conectados ao canal de eventos", async () => {
    const { agent } = await createRunningAgentWithService("e2e-shutdown", 7008);
    const secondApp = await buildApp();
    const secondUrl = await secondApp.listen({ port: 0, host: "127.0.0.1" });
    const events = await openEventStream(`${secondUrl}/agent/events`, asAgent(agent.token));
    expect(events.response.status).toBe(200);

    const startedAt = Date.now();
    await secondApp.close();

    expect(Date.now() - startedAt).toBeLessThan(2000);
    await expect(events.nextEvent(1000)).rejects.toThrow("Stream SSE encerrado");
  });
});
