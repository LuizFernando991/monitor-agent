import { fileURLToPath } from "node:url";
import { config } from "dotenv";

const TEST_DATABASE_SUFFIX = "_test";

export function resolveE2eDatabaseUrl(): string {
  config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)), quiet: true });

  const explicitUrl = process.env.E2E_DATABASE_URL;
  if (explicitUrl) return assertIsTestDatabase(explicitUrl);

  const baseUrl = process.env.DATABASE_URL;
  if (!baseUrl) throw new Error("Defina DATABASE_URL ou E2E_DATABASE_URL no .env para rodar os testes e2e");

  const url = new URL(baseUrl);
  url.pathname = `${url.pathname}${TEST_DATABASE_SUFFIX}`;
  return url.toString();
}

export function assertIsTestDatabase(databaseUrl: string): string {
  if (!new URL(databaseUrl).pathname.endsWith(TEST_DATABASE_SUFFIX)) {
    throw new Error(`Os testes e2e apagam dados: o banco precisa terminar em "${TEST_DATABASE_SUFFIX}"`);
  }
  return databaseUrl;
}
