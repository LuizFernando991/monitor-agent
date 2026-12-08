import type { z } from "zod";
import type { Prisma } from "../../../generated/prisma/client.js";
import type { createServiceSchema, updateServiceSchema } from "../services.schemas.js";

export type Availability = "online" | "offline" | "paused" | "agent_stopped" | "unknown";

export type ServiceWithRelations = Prisma.ServiceGetPayload<{ include: { agent: true; results: true } }>;

export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
