import type { CheckResult } from "../../../generated/prisma/client.js";
import { getAgentStatus } from "../../agents/helpers/agent-status.js";
import type { ServiceWithAgent } from "../types/services.types.js";
import { resolveAvailability } from "./availability.js";

export function toCheckResultDto(result: CheckResult) {
  return {
    id: result.id,
    checked_at: result.checkedAt,
    received_at: result.receivedAt,
    available: result.available,
    latency_ms: result.latencyMs,
    error: result.error,
  };
}

export function toServiceDto(service: ServiceWithAgent, recentChecks: CheckResult[], now: Date) {
  const agentStatus = getAgentStatus(service.agent.lastSeenAt, now);
  const lastResult = recentChecks.at(-1);
  return {
    id: service.id,
    name: service.name,
    host: service.host,
    port: service.port,
    interval_seconds: service.intervalSeconds,
    paused: service.paused,
    collection_state: service.paused ? "paused" : "active",
    availability: resolveAvailability(service.paused, agentStatus, lastResult),
    agent: { id: service.agent.id, name: service.agent.name, status: agentStatus },
    last_check: lastResult ? toCheckResultDto(lastResult) : null,
    recent_checks: recentChecks.map(toCheckResultDto),
    created_at: service.createdAt,
    updated_at: service.updatedAt,
  };
}
