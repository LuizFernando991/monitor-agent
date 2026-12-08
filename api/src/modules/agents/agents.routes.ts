import type { FastifyInstance } from "fastify";
import { parseOrThrow } from "../../shared/validation.js";
import { createAgentSchema } from "./agents.schemas.js";
import { createAgent, listAgents } from "./agents.service.js";

export async function agentsRoutes(app: FastifyInstance) {
  app.get("/agents", async () => listAgents());

  app.post("/agents", async (request, reply) => {
    const input = parseOrThrow(createAgentSchema, request.body);
    const agent = await createAgent(input);
    return reply.code(201).send(agent);
  });
}
