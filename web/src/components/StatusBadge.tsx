import { agentStatusLabels, availabilityLabels } from "../helpers/availability";
import type { AgentStatus, Availability } from "../types/api.types";

export function AvailabilityBadge({ availability }: { availability: Availability }) {
  return <span className={`badge badge--${availability}`}>{availabilityLabels[availability]}</span>;
}

export function AgentStatusBadge({ status }: { status: AgentStatus }) {
  return <span className={`badge badge--agent-${status}`}>{agentStatusLabels[status]}</span>;
}
