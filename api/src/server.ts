import { buildApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./infra/database/prisma.js";

const app = await buildApp({ logger: true });

async function shutdown(signal: string) {
  app.log.info(`${signal} recebido, encerrando`);
  await app.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

try {
  await app.listen({ port: env.API_PORT, host: env.API_HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
