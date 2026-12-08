import { z } from "zod";

const HOSTNAME_REGEX =
  /^(?![\d.]+$)(?=.{1,253}$)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

export const DEFAULT_INTERVAL_SECONDS = 15;
export const MAX_INTERVAL_SECONDS = 86_400;

const hostSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine(
    (value) =>
      z.ipv4().safeParse(value).success || z.ipv6().safeParse(value).success || HOSTNAME_REGEX.test(value),
    { message: "Informe um hostname, IPv4 ou IPv6 válido" },
  );

const portSchema = z.int().min(1).max(65_535);

const intervalSecondsSchema = z.int().min(1).max(MAX_INTERVAL_SECONDS);

export const createServiceSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  host: hostSchema,
  port: portSchema,
  agent_id: z.int().positive(),
  interval_seconds: intervalSecondsSchema.default(DEFAULT_INTERVAL_SECONDS),
});

export const updateServiceSchema = z
  .strictObject({
    interval_seconds: intervalSecondsSchema.optional(),
    paused: z.boolean().optional(),
  })
  .refine((value) => value.interval_seconds !== undefined || value.paused !== undefined, {
    message: "Informe interval_seconds e/ou paused",
  });

export const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
