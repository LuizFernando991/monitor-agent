import { useState } from "react";
import { describeError } from "../helpers/form-errors";
import { useDeleteService, useUpdateService } from "../hooks/use-service-mutations";
import type { ServiceRowProps } from "../types/components.types";

export function ServiceActions({ service }: ServiceRowProps) {
  const updateService = useUpdateService();
  const deleteService = useDeleteService();
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const busy = updateService.isPending || deleteService.isPending;
  const actionError = updateService.error ?? deleteService.error;

  const togglePause = () => {
    deleteService.reset();
    updateService.mutate({ id: service.id, changes: { paused: !service.paused } });
  };

  const confirmDelete = () => {
    updateService.reset();
    deleteService.mutate(service.id, { onSettled: () => setConfirmingDelete(false) });
  };

  return (
    <div className="actions">
      {confirmingDelete ? (
        <>
          <span className="small">Excluir {service.name}?</span>
          <button type="button" className="button button--danger" onClick={confirmDelete} disabled={busy}>
            {deleteService.isPending ? "Excluindo…" : "Confirmar"}
          </button>
          <button type="button" className="button" onClick={() => setConfirmingDelete(false)} disabled={busy}>
            Cancelar
          </button>
        </>
      ) : (
        <>
          <button type="button" className="button" onClick={togglePause} disabled={busy}>
            {updateService.isPending ? "Salvando…" : service.paused ? "Retomar" : "Pausar"}
          </button>
          <button type="button" className="button button--danger-outline" onClick={() => setConfirmingDelete(true)} disabled={busy}>
            Excluir
          </button>
        </>
      )}
      {actionError && (
        <div className="field__error" role="alert">
          {describeError(actionError)}
        </div>
      )}
    </div>
  );
}
