import { describeError } from "../helpers/form-errors";
import { formatTime } from "../helpers/format";
import { describeManualCheck, manualCheckTone, manualCheckUnavailableReason } from "../helpers/manual-check";
import type { ManualCheckProps, ManualCheckResultProps } from "../types/components.types";
import { RefreshIcon } from "./Icons";

export function ManualCheckButton({ service, manualCheck }: ManualCheckProps) {
  const unavailableReason = manualCheckUnavailableReason(service);

  return (
    <button
      type="button"
      className="button button--soft"
      onClick={manualCheck.start}
      disabled={manualCheck.checking || unavailableReason !== null}
      title={unavailableReason ?? "Testa a conexão agora, sem esperar o intervalo"}
    >
      <span className={manualCheck.checking ? "spin" : undefined}>
        <RefreshIcon />
      </span>
      {manualCheck.checking ? "Verificando…" : "Verificar agora"}
    </button>
  );
}

export function ManualCheckResult({ manualCheck }: ManualCheckResultProps) {
  const { current, error } = manualCheck;

  if (error) {
    return (
      <span className="pill pill--offline" role="alert">
        <strong>Verificação manual</strong>
        {describeError(error)}
      </span>
    );
  }
  if (!current || current.status === "pending") return null;

  return (
    <span className={`pill pill--${manualCheckTone(current)}`} role="status">
      <strong>Verificação manual</strong>
      {describeManualCheck(current)}
      {current.result && <span className="pill__time">{formatTime(new Date(current.result.checked_at).getTime())}</span>}
    </span>
  );
}
