import type { Agent, Service } from "../types/api.types";
import type { AgentGroup } from "../types/components.types";

export function groupServicesByAgent(agents: Agent[], services: Service[]): AgentGroup[] {
  const groups = new Map<number, AgentGroup>(agents.map((agent) => [agent.id, { agent, services: [] }]));
  for (const service of services) {
    const group = groups.get(service.agent.id);
    if (group) {
      group.services.push(service);
    } else {
      groups.set(service.agent.id, { agent: { ...service.agent, last_seen_at: null }, services: [service] });
    }
  }
  return [...groups.values()];
}
