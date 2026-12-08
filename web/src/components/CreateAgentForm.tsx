import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { applyApiErrorToForm } from "../helpers/form-errors";
import { useCreateAgent } from "../hooks/use-agent-mutations";
import { createAgentFormSchema } from "../schemas/agent-form.schemas";
import type { CreateAgentFormInput, CreateAgentFormValues } from "../types/forms.types";
import { AgentTokenNotice } from "./AgentTokenNotice";
import { FormField } from "./FormField";

const CREATE_AGENT_FIELDS = ["name"] as const;

export function CreateAgentForm() {
  const createAgent = useCreateAgent();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CreateAgentFormInput, unknown, CreateAgentFormValues>({
    resolver: zodResolver(createAgentFormSchema),
    defaultValues: { name: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await createAgent.mutateAsync(values);
      reset({ name: "" });
    } catch (error) {
      applyApiErrorToForm(error, setError, CREATE_AGENT_FIELDS, "name");
    }
  });

  return (
    <section className="card">
      <h2>Novo agente</h2>
      <form className="agent-form" onSubmit={onSubmit} noValidate>
        <FormField label="Nome" htmlFor="agent-name" error={errors.name?.message}>
          <input id="agent-name" placeholder="lab-agent-02" {...register("name")} />
        </FormField>
        <div className="create-form__actions">
          <button type="submit" className="button button--primary" disabled={isSubmitting}>
            {isSubmitting ? "Criando…" : "Criar agente"}
          </button>
        </div>
      </form>
      {errors.root?.server && (
        <p className="field__error" role="alert">
          {errors.root.server.message}
        </p>
      )}
      {createAgent.data && <AgentTokenNotice agent={createAgent.data} onClose={() => createAgent.reset()} />}
    </section>
  );
}
