import type { CheckRequestStatus } from "../../../generated/prisma/client.js";
import type { ResolvedCheckRequestStatus } from "../types/check-requests.types.js";

export const CHECK_REQUEST_TIMEOUT_SECONDS = 60;

export function checkRequestExpirationThreshold(now: Date): Date {
  return new Date(now.getTime() - CHECK_REQUEST_TIMEOUT_SECONDS * 1000);
}

export function resolveCheckRequestStatus(
  status: CheckRequestStatus,
  requestedAt: Date,
  now: Date,
): ResolvedCheckRequestStatus {
  if (status === "pending" && requestedAt < checkRequestExpirationThreshold(now)) return "expired";
  return status;
}
