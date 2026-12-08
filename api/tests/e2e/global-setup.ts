import { execFileSync } from "node:child_process";
import { resolveE2eDatabaseUrl } from "./e2e-database-url.js";

function describeCommandFailure(error: unknown): string {
  const stderr = (error as { stderr?: Buffer }).stderr?.toString().trim();
  return stderr || (error instanceof Error ? error.message : String(error));
}

export default function applyMigrationsToTestDatabase() {
  try {
    execFileSync("npx", ["prisma", "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: resolveE2eDatabaseUrl() },
      stdio: "pipe",
    });
  } catch (error) {
    throw new Error(
      `Não foi possível preparar o banco dos testes e2e. O Postgres está rodando (docker compose up -d db)?\n${describeCommandFailure(error)}`,
    );
  }
}
