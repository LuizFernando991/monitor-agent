import type { z } from "zod";
import type { createAgentSchema } from "../agents.schemas.js";

export type AgentStatus = "running" | "stopped";

export type CreateAgentInput = z.infer<typeof createAgentSchema>;
