import { prisma } from "../../infra/database/prisma.js";
import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from "../../shared/errors.js";
import { isRecordNotFoundError } from "../../shared/prisma-errors.js";
import { hashAgentToken } from "../../shared/security/token.js";
import { toCheckResultDto } from "../services/helpers/services.mappers.js";
import { toAgentServiceConfigDto } from "./helpers/agent-api.mappers.js";
import { isTooFarInTheFuture, MAX_CLOCK_SKEW_SECONDS } from "./helpers/clock-skew.js";
import type { AuthenticatedAgent, RecordCheckResultInput } from "./types/agent-api.types.js";

export async function authenticateAgent(token: string): Promise<AuthenticatedAgent> {
  try {
    return await prisma.agent.update({
      where: { tokenHash: hashAgentToken(token) },
      data: { lastSeenAt: new Date() },
      select: { id: true, name: true },
    });
  } catch (error) {
    if (isRecordNotFoundError(error)) throw new UnauthorizedError();
    throw error;
  }
}

export async function listAgentServices(agentId: number) {
  const services = await prisma.service.findMany({
    where: { agentId, deletedAt: null, paused: false },
    select: { id: true, name: true, host: true, port: true, intervalSeconds: true },
    orderBy: { id: "asc" },
  });
  return services.map(toAgentServiceConfigDto);
}

export async function recordCheckResult(agentId: number, input: RecordCheckResultInput) {
  if (isTooFarInTheFuture(input.checked_at, new Date())) {
    throw new ValidationError({
      formErrors: [],
      fieldErrors: { checked_at: [`Horário mais de ${MAX_CLOCK_SKEW_SECONDS}s no futuro`] },
    });
  }

  const service = await prisma.service.findFirst({
    where: { id: input.service_id, agentId },
    select: { id: true, paused: true, deletedAt: true },
  });
  if (!service) throw new NotFoundError("Serviço");
  if (service.deletedAt) throw new ConflictError("Serviço excluído: resultado descartado");
  if (service.paused) throw new ConflictError("Serviço pausado: resultado descartado");

  const result = await prisma.checkResult.create({
    data: {
      serviceId: service.id,
      checkedAt: input.checked_at,
      available: input.available,
      latencyMs: input.latency_ms,
      error: input.error,
    },
  });
  return { service_id: service.id, ...toCheckResultDto(result) };
}
