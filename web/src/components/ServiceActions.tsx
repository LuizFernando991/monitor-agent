import { useState } from "react";
import { describeError } from "../helpers/form-errors";
import { useDeleteService, useUpdateService } from "../hooks/use-service-mutations";
import type { ServiceRowProps } from "../types/components.types";
import { PauseIcon, PlayIcon, TrashIcon } from "./Icons";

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
          <span className="actions__question">Excluir {service.name}?</span>
          <button type="button" className="button button--danger" onClick={confirmDelete} disabled={busy}>
            {deleteService.isPending ? "Excluindo…" : "Confirmar"}
          </button>
          <button type="button" className="button button--ghost" onClick={() => setConfirmingDelete(false)} disabled={busy}>
            Cancelar
          </button>
        </>
      ) : (
        <>
          <button type="button" className="button button--ghost" onClick={togglePause} disabled={busy}>
            {service.paused ? <PlayIcon /> : <PauseIcon />}
            {updateService.isPending ? "Salvando…" : service.paused ? "Retomar" : "Pausar"}
          </button>
          <button
            type="button"
            className="button button--ghost button--ghost-danger"
            onClick={() => setConfirmingDelete(true)}
            disabled={busy}
          >
            <TrashIcon />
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
