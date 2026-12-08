import type { CheckResult } from "../../../generated/prisma/client.js";
import type { AgentStatus } from "../../agents/types/agents.types.js";
import type { Availability } from "../types/services.types.js";

export function resolveAvailability(
  paused: boolean,
  agentStatus: AgentStatus,
  lastResult: CheckResult | undefined,
): Availability {
  if (paused) return "paused";
  if (agentStatus === "stopped") return "agent_stopped";
  if (!lastResult) return "unknown";
  return lastResult.available ? "online" : "offline";
}
