import { prisma } from "../../src/infra/database/prisma.js";
import { assertIsTestDatabase } from "./e2e-database-url.js";

export async function resetDatabase() {
  assertIsTestDatabase(process.env.DATABASE_URL ?? "");
  await prisma.$executeRaw`TRUNCATE check_requests, check_results, services, agents RESTART IDENTITY CASCADE`;
}
