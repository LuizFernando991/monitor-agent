import type { FastifyInstance } from "fastify";
import { idParamsSchema } from "../../shared/schemas.js";
import { parseOrThrow } from "../../shared/validation.js";
import { getCheckRequest, requestManualCheck } from "./check-requests.service.js";

export async function checkRequestsRoutes(app: FastifyInstance) {
  app.post("/services/:id/checks", async (request, reply) => {
    const { id } = parseOrThrow(idParamsSchema, request.params);
    const outcome = await requestManualCheck(id);
    return reply.code(outcome.created ? 202 : 200).send(outcome.request);
  });

  app.get("/check-requests/:id", async (request) => {
    const { id } = parseOrThrow(idParamsSchema, request.params);
    return getCheckRequest(id);
  });
}
