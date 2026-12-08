import { z } from "zod";

export const recordCheckResultSchema = z.strictObject({
  service_id: z.int().positive(),
  checked_at: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  available: z.boolean(),
  latency_ms: z.int().min(0).max(600_000).nullable().default(null),
  error: z.string().trim().max(500).nullable().default(null),
  request_id: z.int().positive().optional(),
});
