import type { FastifyRequest } from "fastify";
import { UnauthorizedError } from "../../../shared/errors.js";
import type { AuthenticatedAgent } from "../types/agent-api.types.js";

export function requireAgent(request: FastifyRequest): AuthenticatedAgent {
  if (!request.agent) throw new UnauthorizedError();
  return request.agent;
}
