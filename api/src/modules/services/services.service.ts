import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../infra/database/prisma.js";
import { NotFoundError, ValidationError } from "../../shared/errors.js";
import { toCheckResultDto, toServiceDto } from "./helpers/services.mappers.js";
import type { CreateServiceInput, UpdateServiceInput } from "./types/services.types.js";

const serviceWithAgentAndLastResult = {
  agent: true,
  results: { orderBy: { checkedAt: "desc" }, take: 1 },
} satisfies Prisma.ServiceInclude;

async function findActiveServiceOrThrow(id: number) {
  const service = await prisma.service.findFirst({
    where: { id, deletedAt: null },
    include: serviceWithAgentAndLastResult,
  });
  if (!service) throw new NotFoundError("Serviço");
  return service;
}

export async function listServices() {
  const services = await prisma.service.findMany({
    where: { deletedAt: null },
    include: serviceWithAgentAndLastResult,
    orderBy: { id: "asc" },
  });
  const now = new Date();
  return services.map((service) => toServiceDto(service, now));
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
    include: serviceWithAgentAndLastResult,
  });
  return toServiceDto(service, new Date());
}

export async function updateService(id: number, input: UpdateServiceInput) {
  const { count } = await prisma.service.updateMany({
    where: { id, deletedAt: null },
    data: { intervalSeconds: input.interval_seconds, paused: input.paused },
  });
  if (count === 0) throw new NotFoundError("Serviço");

  return toServiceDto(await findActiveServiceOrThrow(id), new Date());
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
