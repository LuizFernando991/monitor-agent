import { z } from "zod";

export const createAgentFormSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome do agente").max(100, "Use no máximo 100 caracteres"),
});
