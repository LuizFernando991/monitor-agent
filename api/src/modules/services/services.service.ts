import type { CheckResult } from "../../generated/prisma/client.js";
import { prisma } from "../../infra/database/prisma.js";
import { NotFoundError, ValidationError } from "../../shared/errors.js";
import { groupChecksByService, RECENT_CHECKS_PER_SERVICE } from "./helpers/recent-checks.js";
import { toCheckResultDto, toServiceDto } from "./helpers/services.mappers.js";
import type { CreateServiceInput, UpdateServiceInput } from "./types/services.types.js";

async function findActiveServiceOrThrow(id: number) {
  const service = await prisma.service.findFirst({
    where: { id, deletedAt: null },
    include: { agent: true },
  });
  if (!service) throw new NotFoundError("Serviço");
  return service;
}

async function findRecentChecks(serviceIds: number[]): Promise<Map<number, CheckResult[]>> {
  if (serviceIds.length === 0) return new Map();
  const checks = await prisma.$queryRaw<CheckResult[]>`
    SELECT recent.id,
           recent.service_id AS "serviceId",
           recent.checked_at AS "checkedAt",
           recent.received_at AS "receivedAt",
           recent.available,
           recent.latency_ms AS "latencyMs",
           recent.error
    FROM unnest(${serviceIds}::int[]) AS requested(service_id)
    CROSS JOIN LATERAL (
      SELECT *
      FROM check_results
      WHERE check_results.service_id = requested.service_id
      ORDER BY check_results.checked_at DESC
      LIMIT ${RECENT_CHECKS_PER_SERVICE}
    ) AS recent`;
  return groupChecksByService(checks);
}

export async function listServices() {
  const services = await prisma.service.findMany({
    where: { deletedAt: null },
    include: { agent: true },
    orderBy: { id: "asc" },
  });
  const recentChecks = await findRecentChecks(services.map((service) => service.id));
  const now = new Date();
  return services.map((service) => toServiceDto(service, recentChecks.get(service.id) ?? [], now));
}

export async function createService(input: CreateServiceInput) {
  const agent = await prisma.agent.findUnique({ where: { id: input.agent_id }, select: { id: true } });
  if (!agent) {
    throw new ValidationError({ formErrors: [], fieldErrors: { agent_id: ["Agente não encontrado"] } });
  }

  const service = await prisma.service.create({
    data: {
      name: input.name,
      host: input.host,
      port: input.port,
      agentId: input.agent_id,
      intervalSeconds: input.interval_seconds,
    },
    include: { agent: true },
  });
  return toServiceDto(service, [], new Date());
}

export async function updateService(id: number, input: UpdateServiceInput) {
  const { count } = await prisma.service.updateMany({
    where: { id, deletedAt: null },
    data: { intervalSeconds: input.interval_seconds, paused: input.paused },
  });
  if (count === 0) throw new NotFoundError("Serviço");

  const service = await findActiveServiceOrThrow(id);
  const recentChecks = await findRecentChecks([id]);
  return toServiceDto(service, recentChecks.get(id) ?? [], new Date());
}

export async function deleteService(id: number) {
  const { count } = await prisma.service.updateMany({
    where: { id, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (count === 0) throw new NotFoundError("Serviço");
}

export async function getServiceHistory(id: number, limit: number) {
  await findActiveServiceOrThrow(id);
  const results = await prisma.checkResult.findMany({
    where: { serviceId: id },
    orderBy: { checkedAt: "desc" },
    take: limit,
  });
  return { service_id: id, results: results.map(toCheckResultDto) };
}
