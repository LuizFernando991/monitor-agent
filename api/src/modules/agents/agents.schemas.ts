import { z } from "zod";

export const createAgentSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
});
