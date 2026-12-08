import { formatDateTime } from "../helpers/format";
import { describeCheck, STATUS_BAR_SLOTS } from "../helpers/uptime";
import type { StatusBarProps } from "../types/components.types";

export function StatusBar({ checks, faded = false }: StatusBarProps) {
  const visibleChecks = checks.slice(-STATUS_BAR_SLOTS);
  const emptySlots = STATUS_BAR_SLOTS - visibleChecks.length;
  const oldest = visibleChecks[0];

  return (
    <div className={faded ? "status-bar status-bar--faded" : "status-bar"}>
      <div className="status-bar__slots" role="img" aria-label={`Últimas ${visibleChecks.length} coletas`}>
        {Array.from({ length: emptySlots }, (_, index) => (
          <span key={`empty-${index}`} className="status-bar__slot status-bar__slot--empty" title="Sem coleta" />
        ))}
        {visibleChecks.map((check) => (
          <span
            key={check.id}
            className={`status-bar__slot ${check.available ? "status-bar__slot--up" : "status-bar__slot--down"}`}
            title={describeCheck(check, formatDateTime(check.checked_at))}
          />
        ))}
      </div>
      <div className="status-bar__legend">
        <span>{oldest ? formatDateTime(oldest.checked_at) : "sem coletas"}</span>
        <span>agora</span>
      </div>
    </div>
  );
}
