import { formatTimeAgo } from "../helpers/format";
import type { AgentSectionProps } from "../types/components.types";
import { ServiceCard } from "./ServiceCard";
import { AgentStatusBadge } from "./StatusBadge";

export function AgentSection({ group }: AgentSectionProps) {
  const { agent, services } = group;
  const online = services.filter((service) => service.availability === "online").length;

  return (
    <section className="agent-section">
      <header className="agent-section__header">
        <div className="agent-section__title">
          <h2>{agent.name}</h2>
          <AgentStatusBadge status={agent.status} />
          <span className="muted small">{formatTimeAgo(agent.last_seen_at)}</span>
        </div>
        <span className="muted small">
          {services.length === 0 ? "nenhum serviço" : `${online} de ${services.length} online`}
        </span>
      </header>
      {services.length === 0 ? (
        <p className="agent-section__empty muted">Nenhum serviço vinculado a este agente.</p>
      ) : (
        <div className="agent-section__services">
          {services.map((service) => (
            <ServiceCard key={service.id} service={service} />
          ))}
        </div>
      )}
    </section>
  );
}
