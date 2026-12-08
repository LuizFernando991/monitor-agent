import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ApiRequestError } from "../api/http";

const HTTP_CONFLICT = 409;

export function applyApiErrorToForm<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
  conflictField?: Path<T>,
): void {
  if (!(error instanceof ApiRequestError)) {
    setError("root.server", { type: "server", message: "Erro inesperado. Tente de novo." });
    return;
  }

  if (conflictField && error.status === HTTP_CONFLICT) {
    setError(conflictField, { type: "server", message: error.message });
    return;
  }

  const fieldErrors = error.body?.error.details?.fieldErrors ?? {};
  let appliedToField = false;
  for (const field of fields) {
    const message = fieldErrors[field]?.[0];
    if (message) {
      setError(field, { type: "server", message });
      appliedToField = true;
    }
  }
  if (!appliedToField) {
    setError("root.server", { type: "server", message: error.message });
  }
}

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : "Erro inesperado";
}
