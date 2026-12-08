import { z } from "zod";
import { ValidationError } from "./errors.js";

z.config(z.locales.ptBR());

export function parseOrThrow<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(z.flattenError(result.error));
  }
  return result.data;
}
