import { execFileSync } from "node:child_process";
import { resolveE2eDatabaseUrl } from "./e2e-database-url.js";

export default function applyMigrationsToTestDatabase() {
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: resolveE2eDatabaseUrl() },
    stdio: "pipe",
  });
}
