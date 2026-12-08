import { defineConfig } from "vitest/config";
import { resolveE2eDatabaseUrl } from "./tests/e2e/e2e-database-url.js";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["src/**/tests/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "e2e",
          include: ["tests/e2e/**/*.e2e.test.ts"],
          globalSetup: ["tests/e2e/global-setup.ts"],
          env: { DATABASE_URL: resolveE2eDatabaseUrl() },
          fileParallelism: false,
        },
      },
    ],
  },
});
