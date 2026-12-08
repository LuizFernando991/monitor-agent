import type { CheckResult } from "../types/api.types";

export const STATUS_BAR_SLOTS = 40;

export function computeUptime(checks: CheckResult[]): number | null {
  if (checks.length === 0) return null;
  const online = checks.filter((check) => check.available).length;
  return (online / checks.length) * 100;
}

export function formatUptime(uptime: number | null): string {
  if (uptime === null) return "—";
  return `${uptime.toFixed(uptime === 100 || uptime === 0 ? 0 : 1)}%`;
}

export function averageLatency(checks: CheckResult[]): number | null {
  const latencies = checks.flatMap((check) => (check.latency_ms === null ? [] : [check.latency_ms]));
  if (latencies.length === 0) return null;
  return Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length);
}

export function describeCheck(check: CheckResult, formattedTime: string): string {
  if (check.available) return `${formattedTime} · Online · ${check.latency_ms ?? "?"}ms`;
  return `${formattedTime} · Offline · ${check.error ?? "sem detalhe"}`;
}
