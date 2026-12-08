import { formatDateTime } from "../helpers/format";
import { averageLatency, computeUptime, formatUptime } from "../helpers/uptime";
import type { ServiceRowProps } from "../types/components.types";
import { IntervalField } from "./IntervalField";
import { ServiceActions } from "./ServiceActions";
import { StatusBar } from "./StatusBar";
import { AvailabilityBadge } from "./StatusBadge";

export function ServiceCard({ service }: ServiceRowProps) {
  const uptime = computeUptime(service.recent_checks);
  const latency = averageLatency(service.recent_checks);
  const lastCheck = service.last_check;

  return (
    <article className={`service service--${service.availability}`}>
      <header className="service__header">
        <span className={`dot dot--${service.availability}`} aria-hidden="true" />
        <div className="service__title">
          <h3>{service.name}</h3>
          <span className="mono muted">
            {service.host}:{service.port}
          </span>
        </div>
        <AvailabilityBadge availability={service.availability} />
        <dl className="service__metrics">
          <div>
            <dt>Uptime</dt>
            <dd>{formatUptime(uptime)}</dd>
          </div>
          <div>
            <dt>Latência</dt>
            <dd>{latency === null ? "—" : `${latency}ms`}</dd>
          </div>
        </dl>
      </header>

      <StatusBar checks={service.recent_checks} faded={service.paused} />

      <footer className="service__footer">
        <span className="muted small">
          Última coleta: {formatDateTime(lastCheck?.checked_at ?? null)}
          {lastCheck && !lastCheck.available && lastCheck.error && <> · {lastCheck.error}</>}
        </span>
        <div className="service__controls">
          <label className="small muted" htmlFor={`interval-${service.id}`}>
            Intervalo
          </label>
          <IntervalField service={service} />
          <ServiceActions service={service} />
        </div>
      </footer>
    </article>
  );
}
