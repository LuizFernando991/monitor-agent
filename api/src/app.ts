import helmet from "@fastify/helmet";
import Fastify, { type FastifyServerOptions } from "fastify";
import { errorHandler } from "./http/error-handler.js";
import { closeAllSseStreams } from "./http/sse-stream.js";
import { agentApiRoutes } from "./modules/agent-api/agent-api.routes.js";
import { agentsRoutes } from "./modules/agents/agents.routes.js";
import { checkRequestsRoutes } from "./modules/check-requests/check-requests.routes.js";
import { healthRoutes } from "./modules/health/health.routes.js";
import { servicesRoutes } from "./modules/services/services.routes.js";

export async function buildApp(options: FastifyServerOptions = {}) {
  const app = Fastify(options);

  await app.register(helmet, { global: true });

  app.setErrorHandler(errorHandler);
  app.addHook("preClose", (done) => {
    closeAllSseStreams();
    done();
  });
  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send({
      error: { code: "NOT_FOUND", message: `Rota ${request.method} ${request.url} não encontrada` },
    }),
  );

  await app.register(healthRoutes);
  await app.register(agentsRoutes, { prefix: "/api" });
  await app.register(servicesRoutes, { prefix: "/api" });
  await app.register(checkRequestsRoutes, { prefix: "/api" });
  await app.register(agentApiRoutes, { prefix: "/agent" });

  return app;
}
