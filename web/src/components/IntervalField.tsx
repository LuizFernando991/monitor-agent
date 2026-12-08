import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { applyApiErrorToForm } from "../helpers/form-errors";
import { useUpdateService } from "../hooks/use-service-mutations";
import { intervalFormSchema } from "../schemas/service-form.schemas";
import type { ServiceRowProps } from "../types/components.types";
import type { IntervalFormInput, IntervalFormValues } from "../types/forms.types";

export function IntervalField({ service }: ServiceRowProps) {
  const updateService = useUpdateService();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<IntervalFormInput, unknown, IntervalFormValues>({
    resolver: zodResolver(intervalFormSchema),
    defaultValues: { interval_seconds: service.interval_seconds },
  });

  useEffect(() => {
    if (!isDirty) reset({ interval_seconds: service.interval_seconds });
  }, [service.interval_seconds, isDirty, reset]);

  const save = handleSubmit(async (values) => {
    if (values.interval_seconds === service.interval_seconds) {
      reset(values);
      return;
    }
    try {
      await updateService.mutateAsync({ id: service.id, changes: values });
      reset(values);
    } catch (error) {
      applyApiErrorToForm(error, setError, ["interval_seconds"]);
    }
  });

  const errorMessage = errors.interval_seconds?.message ?? errors.root?.server?.message;

  return (
    <form className="interval" onSubmit={save} noValidate>
      <input
        id={`interval-${service.id}`}
        aria-label={`Intervalo de ${service.name} em segundos`}
        className={errorMessage ? "interval__input interval__input--invalid" : "interval__input"}
        type="number"
        min={1}
        step={1}
        disabled={isSubmitting}
        {...register("interval_seconds", { onBlur: () => void save() })}
        onKeyDown={(event) => {
          if (event.key === "Escape") reset({ interval_seconds: service.interval_seconds });
        }}
      />
      <span className="muted">s</span>
      {errorMessage && (
        <div className="field__error" role="alert">
          {errorMessage}
        </div>
      )}
    </form>
  );
}
