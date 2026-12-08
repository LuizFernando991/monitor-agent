import { groupServicesByAgent } from "../helpers/group-services";
import { useAgents } from "../hooks/use-agents";
import { useServices } from "../hooks/use-services";
import { AgentSection } from "./AgentSection";
import { ErrorBanner } from "./ErrorBanner";
import { Summary } from "./Summary";

export function Dashboard() {
  const agentsQuery = useAgents();
  const servicesQuery = useServices();
  const agents = agentsQuery.data ?? [];
  const services = servicesQuery.data ?? [];
  const error = servicesQuery.error ?? agentsQuery.error;
  const lastUpdatedAt = Math.min(servicesQuery.dataUpdatedAt, agentsQuery.dataUpdatedAt);
  const loading = servicesQuery.isPending || agentsQuery.isPending;

  return (
    <>
      <ErrorBanner title="Falha ao atualizar" error={error} lastUpdatedAt={lastUpdatedAt} />
      <div className={error ? "dashboard stale" : "dashboard"}>
        {loading ? (
          <p className="muted">Carregando…</p>
        ) : (
          <>
            <Summary agents={agents} services={services} />
            {groupServicesByAgent(agents, services).map((group) => (
              <AgentSection key={group.agent.id} group={group} />
            ))}
          </>
        )}
      </div>
    </>
  );
}
