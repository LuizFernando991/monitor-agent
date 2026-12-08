import { formatTimeAgo } from "../helpers/format";
import { useAgents } from "../hooks/use-agents";
import { ErrorBanner } from "./ErrorBanner";
import { AgentStatusBadge } from "./StatusBadge";

export function AgentsPanel() {
  const { data: agents, error, isPending, dataUpdatedAt } = useAgents();

  return (
    <section className="card">
      <h2>Agentes</h2>
      <ErrorBanner title="Falha ao carregar agentes" error={error} lastUpdatedAt={dataUpdatedAt} />
      {isPending && <p className="muted">Carregando…</p>}
      {agents?.length === 0 && <p className="muted">Nenhum agente cadastrado.</p>}
      {agents && agents.length > 0 && (
        <ul className={error ? "agents stale" : "agents"}>
          {agents.map((agent) => (
            <li key={agent.id} className="agent">
              <span className="agent__name">{agent.name}</span>
              <AgentStatusBadge status={agent.status} />
              <span className="muted">{formatTimeAgo(agent.last_seen_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
