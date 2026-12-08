import type { CheckResult } from "../../../generated/prisma/client.js";

export const RECENT_CHECKS_PER_SERVICE = 40;

export function groupChecksByService(checks: CheckResult[]): Map<number, CheckResult[]> {
  const grouped = new Map<number, CheckResult[]>();
  for (const check of checks) {
    const serviceChecks = grouped.get(check.serviceId) ?? [];
    serviceChecks.push(check);
    grouped.set(check.serviceId, serviceChecks);
  }
  for (const serviceChecks of grouped.values()) {
    serviceChecks.sort((a, b) => a.checkedAt.getTime() - b.checkedAt.getTime());
  }
  return grouped;
}
