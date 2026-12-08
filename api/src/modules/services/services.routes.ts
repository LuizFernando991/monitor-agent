import type { FastifyInstance } from "fastify";
import { idParamsSchema } from "../../shared/schemas.js";
import { parseOrThrow } from "../../shared/validation.js";
import { createServiceSchema, historyQuerySchema, updateServiceSchema } from "./services.schemas.js";
import {
  createService,
  deleteService,
  getServiceHistory,
  listServices,
  updateService,
} from "./services.service.js";

export async function servicesRoutes(app: FastifyInstance) {
  app.get("/services", async () => listServices());

  app.post("/services", async (request, reply) => {
    const input = parseOrThrow(createServiceSchema, request.body);
    const service = await createService(input);
    return reply.code(201).send(service);
  });

  app.patch("/services/:id", async (request) => {
    const { id } = parseOrThrow(idParamsSchema, request.params);
    const input = parseOrThrow(updateServiceSchema, request.body);
    return updateService(id, input);
  });

  app.delete("/services/:id", async (request, reply) => {
    const { id } = parseOrThrow(idParamsSchema, request.params);
    await deleteService(id);
    return reply.code(204).send();
  });

  app.get("/services/:id/history", async (request) => {
    const { id } = parseOrThrow(idParamsSchema, request.params);
    const { limit } = parseOrThrow(historyQuerySchema, request.query);
    return getServiceHistory(id, limit);
  });
}
