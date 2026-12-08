import Fastify, { type FastifyServerOptions } from "fastify";
import { errorHandler } from "./http/error-handler.js";
import { healthRoutes } from "./modules/health/health.routes.js";

export async function buildApp(options: FastifyServerOptions = {}) {
  const app = Fastify(options);

  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send({
      error: { code: "NOT_FOUND", message: `Rota ${request.method} ${request.url} não encontrada` },
    }),
  );

  await app.register(healthRoutes);

  return app;
}
