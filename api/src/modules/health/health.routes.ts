import type { FastifyInstance } from "fastify";
import { prisma } from "../../infra/database/prisma.js";

export async function healthRoutes(app: FastifyInstance) {
  app.get("/health", async (request, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: "ok", db: "ok" };
    } catch (err) {
      request.log.error(err, "health check: banco indisponível");
      return reply.code(503).send({ status: "error", db: "unavailable" });
    }
  });
}
