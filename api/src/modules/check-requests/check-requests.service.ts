import { prisma } from "../../infra/database/prisma.js";
import { publishAgentEvent } from "../../infra/events/agent-events.js";
import { ConflictError, NotFoundError } from "../../shared/errors.js";
import { isUniqueConstraintError } from "../../shared/prisma-errors.js";
import { getAgentStatus } from "../agents/helpers/agent-status.js";
import { checkRequestExpirationThreshold } from "./helpers/check-request-status.js";
import { toCheckRequestDto, toCheckRequestEvent } from "./helpers/check-requests.mappers.js";
import type { ManualCheckOutcome } from "./types/check-requests.types.js";

async function findPendingRequest(serviceId: number) {
  return prisma.checkRequest.findFirst({
    where: { serviceId, status: "pending" },
    include: { checkResult: true },
  });
}

export async function requestManualCheck(serviceId: number): Promise<ManualCheckOutcome> {
  const service = await prisma.service.findFirst({
    where: { id: serviceId, deletedAt: null },
    include: { agent: true },
  });
  if (!service) throw new NotFoundError("Serviço");
  if (service.paused) throw new ConflictError("Serviço pausado: retome a coleta para verificar agora");

  const now = new Date();
  if (getAgentStatus(service.agent.lastSeenAt, now) === "stopped") {
    throw new ConflictError("Agente parado: não há quem execute a verificação");
  }

  await prisma.checkRequest.updateMany({
    where: { serviceId, status: "pending", requestedAt: { lt: checkRequestExpirationThreshold(now) } },
    data: { status: "expired" },
  });

  const openRequest = await findPendingRequest(serviceId);
  if (openRequest) return { created: false, request: toCheckRequestDto(openRequest, now) };

  try {
    const request = await prisma.checkRequest.create({ data: { serviceId }, include: { checkResult: true } });
    publishAgentEvent(service.agentId, toCheckRequestEvent(request, service));
    return { created: true, request: toCheckRequestDto(request, now) };
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
    const concurrentRequest = await findPendingRequest(serviceId);
    if (!concurrentRequest) throw error;
    return { created: false, request: toCheckRequestDto(concurrentRequest, now) };
  }
}

export async function getCheckRequest(id: number) {
  const request = await prisma.checkRequest.findUnique({ where: { id }, include: { checkResult: true } });
  if (!request) throw new NotFoundError("Pedido de verificação");
  return toCheckRequestDto(request, new Date());
}
