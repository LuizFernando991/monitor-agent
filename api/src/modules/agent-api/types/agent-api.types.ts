import type { z } from "zod";
import type { recordCheckResultSchema } from "../agent-api.schemas.js";

export type AuthenticatedAgent = {
  id: number;
  name: string;
};

export type RecordCheckResultInput = z.infer<typeof recordCheckResultSchema>;

declare module "fastify" {
  interface FastifyRequest {
    agent: AuthenticatedAgent | null;
  }
}
