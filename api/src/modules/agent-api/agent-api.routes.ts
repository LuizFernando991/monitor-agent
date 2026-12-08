import type { FastifyInstance } from "fastify";
import { UnauthorizedError } from "../../shared/errors.js";
import { parseOrThrow } from "../../shared/validation.js";
import { recordCheckResultSchema } from "./agent-api.schemas.js";
import { authenticateAgent, listAgentServices, recordCheckResult } from "./agent-api.service.js";
import { extractBearerToken } from "./helpers/bearer-token.js";
import { requireAgent } from "./helpers/require-agent.js";

export async function agentApiRoutes(app: FastifyInstance) {
  app.decorateRequest("agent", null);

  app.addHook("onRequest", async (request) => {
    const token = extractBearerToken(request.headers.authorization);
    if (!token) throw new UnauthorizedError();
    request.agent = await authenticateAgent(token);
  });

  app.get("/services", async (request) => {
    const agent = requireAgent(request);
    return listAgentServices(agent.id);
  });

  app.post("/results", async (request, reply) => {
    const agent = requireAgent(request);
    const input = parseOrThrow(recordCheckResultSchema, request.body);
    const result = await recordCheckResult(agent.id, input);
    return reply.code(201).send(result);
  });
}
