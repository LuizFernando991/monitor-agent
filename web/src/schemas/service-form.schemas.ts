import { z } from "zod";
import { isValidHost } from "../helpers/host";

export const DEFAULT_INTERVAL_SECONDS = 15;
export const MAX_INTERVAL_SECONDS = 86_400;

function numberFromInput<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === "" || value === null ? undefined : value), schema);
}

export const intervalSecondsSchema = numberFromInput(
  z.coerce
    .number({ error: "Informe o intervalo em segundos" })
    .int("Use um número inteiro de segundos")
    .min(1, "O intervalo precisa ser de pelo menos 1 segundo")
    .max(MAX_INTERVAL_SECONDS, `O intervalo pode ser de no máximo ${MAX_INTERVAL_SECONDS} segundos`),
);

export const createServiceFormSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(100, "Use no máximo 100 caracteres"),
  host: z
    .string()
    .trim()
    .min(1, "Informe o endereço")
    .refine(isValidHost, "Informe um hostname, IPv4 ou IPv6 válido"),
  port: numberFromInput(
    z.coerce
      .number({ error: "Informe a porta" })
      .int("A porta precisa ser um número inteiro")
      .min(1, "A porta vai de 1 a 65535")
      .max(65_535, "A porta vai de 1 a 65535"),
  ),
  agent_id: numberFromInput(z.coerce.number({ error: "Selecione o agente" }).int().positive("Selecione o agente")),
  interval_seconds: intervalSecondsSchema,
});

export const intervalFormSchema = z.object({
  interval_seconds: intervalSecondsSchema,
});
