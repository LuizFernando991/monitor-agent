import { formatDateTime } from "../helpers/format";
import { useServices } from "../hooks/use-services";
import { ErrorBanner } from "./ErrorBanner";
import { AvailabilityBadge } from "./StatusBadge";

export function ServicesTable() {
  const { data: services, error, isPending, dataUpdatedAt } = useServices();

  return (
    <section className="card">
      <h2>Serviços</h2>
      <ErrorBanner title="Falha ao carregar serviços" error={error} lastUpdatedAt={dataUpdatedAt} />
      {isPending && <p className="muted">Carregando…</p>}
      {services?.length === 0 && <p className="muted">Nenhum serviço cadastrado.</p>}
      {services && services.length > 0 && (
        <table className={error ? "services stale" : "services"}>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Endereço</th>
              <th>Agente</th>
              <th>Intervalo</th>
              <th>Coleta</th>
              <th>Disponibilidade</th>
              <th>Última coleta</th>
            </tr>
          </thead>
          <tbody>
            {services.map((service) => (
              <tr key={service.id}>
                <td>{service.name}</td>
                <td className="mono">
                  {service.host}:{service.port}
                </td>
                <td>{service.agent.name}</td>
                <td>{service.interval_seconds}s</td>
                <td>{service.collection_state === "active" ? "Ativa" : "Pausada"}</td>
                <td>
                  <AvailabilityBadge availability={service.availability} />
                  {service.availability === "offline" && service.last_check?.error && (
                    <div className="muted small">{service.last_check.error}</div>
                  )}
                </td>
                <td>
                  {formatDateTime(service.last_check?.checked_at ?? null)}
                  {service.last_check?.latency_ms != null && (
                    <div className="muted small">{service.last_check.latency_ms}ms</div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
