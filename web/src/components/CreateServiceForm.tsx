import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { applyApiErrorToForm } from "../helpers/form-errors";
import { useAgents } from "../hooks/use-agents";
import { useCreateService } from "../hooks/use-service-mutations";
import { createServiceFormSchema, DEFAULT_INTERVAL_SECONDS } from "../schemas/service-form.schemas";
import type { CreateServiceFormInput, CreateServiceFormValues } from "../types/forms.types";
import { FormField } from "./FormField";

const CREATE_SERVICE_FIELDS = ["name", "host", "port", "agent_id", "interval_seconds"] as const;

export function CreateServiceForm() {
  const { data: agents = [] } = useAgents();
  const createService = useCreateService();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CreateServiceFormInput, unknown, CreateServiceFormValues>({
    resolver: zodResolver(createServiceFormSchema),
    defaultValues: { name: "", host: "", port: "", agent_id: "", interval_seconds: DEFAULT_INTERVAL_SECONDS },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await createService.mutateAsync(values);
      reset({ name: "", host: "", port: "", agent_id: values.agent_id, interval_seconds: DEFAULT_INTERVAL_SECONDS });
    } catch (error) {
      applyApiErrorToForm(error, setError, CREATE_SERVICE_FIELDS);
    }
  });

  return (
    <section className="card">
      <h2>Novo serviço</h2>
      <form className="create-form" onSubmit={onSubmit} noValidate>
        <FormField label="Nome" htmlFor="service-name" error={errors.name?.message}>
          <input id="service-name" placeholder="API de pagamentos" {...register("name")} />
        </FormField>
        <FormField label="Endereço" htmlFor="service-host" error={errors.host?.message}>
          <input id="service-host" placeholder="localhost ou 10.0.0.5" {...register("host")} />
        </FormField>
        <FormField label="Porta" htmlFor="service-port" error={errors.port?.message}>
          <input id="service-port" type="number" min={1} max={65535} placeholder="8080" {...register("port")} />
        </FormField>
        <FormField label="Agente" htmlFor="service-agent" error={errors.agent_id?.message}>
          <select id="service-agent" {...register("agent_id")}>
            <option value="" disabled>
              {agents.length === 0 ? "Nenhum agente cadastrado" : "Selecione"}
            </option>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Intervalo (s)" htmlFor="service-interval" error={errors.interval_seconds?.message}>
          <input id="service-interval" type="number" min={1} step={1} {...register("interval_seconds")} />
        </FormField>
        <div className="create-form__actions">
          <button type="submit" className="button button--primary" disabled={isSubmitting}>
            {isSubmitting ? "Salvando…" : "Adicionar serviço"}
          </button>
        </div>
      </form>
      {errors.root?.server && (
        <p className="field__error" role="alert">
          {errors.root.server.message}
        </p>
      )}
    </section>
  );
}
