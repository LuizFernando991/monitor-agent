import type { Agent } from "../../../generated/prisma/client.js";
import { getAgentStatus } from "./agent-status.js";

export function toAgentDto(agent: Agent, now: Date) {
  return {
    id: agent.id,
    name: agent.name,
    status: getAgentStatus(agent.lastSeenAt, now),
    last_seen_at: agent.lastSeenAt,
    created_at: agent.createdAt,
  };
}
