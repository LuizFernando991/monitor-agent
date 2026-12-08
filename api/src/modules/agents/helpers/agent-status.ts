import type { AgentStatus } from "../types/agents.types.js";

export const AGENT_STALE_AFTER_SECONDS = 15;

export function getAgentStatus(lastSeenAt: Date | null, now: Date = new Date()): AgentStatus {
  if (!lastSeenAt) return "stopped";
  const secondsSinceLastSeen = (now.getTime() - lastSeenAt.getTime()) / 1000;
  return secondsSinceLastSeen <= AGENT_STALE_AFTER_SECONDS ? "running" : "stopped";
}
