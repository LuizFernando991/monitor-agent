import type { z } from "zod";
import type { createServiceFormSchema, intervalFormSchema } from "../schemas/service-form.schemas";

export type CreateServiceFormInput = z.input<typeof createServiceFormSchema>;
export type CreateServiceFormValues = z.output<typeof createServiceFormSchema>;

export type IntervalFormInput = z.input<typeof intervalFormSchema>;
export type IntervalFormValues = z.output<typeof intervalFormSchema>;

export type UpdateServiceChanges = {
  interval_seconds?: number;
  paused?: boolean;
};

export type UpdateServiceVariables = {
  id: number;
  changes: UpdateServiceChanges;
};
