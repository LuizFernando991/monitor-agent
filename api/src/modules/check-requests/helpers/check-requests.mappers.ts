import type { CheckRequest, Service } from "../../../generated/prisma/client.js";
import { toAgentServiceConfigDto } from "../../agent-api/helpers/agent-api.mappers.js";
import { toCheckResultDto } from "../../services/helpers/services.mappers.js";
import type { CheckRequestWithResult } from "../types/check-requests.types.js";
import { resolveCheckRequestStatus } from "./check-request-status.js";

export const CHECK_REQUEST_EVENT = "check-request";

export function toCheckRequestDto(request: CheckRequestWithResult, now: Date) {
  return {
    id: request.id,
    service_id: request.serviceId,
    status: resolveCheckRequestStatus(request.status, request.requestedAt, now),
    requested_at: request.requestedAt,
    completed_at: request.completedAt,
    result: request.checkResult ? toCheckResultDto(request.checkResult) : null,
  };
}

export function toCheckRequestEvent(request: Pick<CheckRequest, "id">, service: Service) {
  return {
    type: CHECK_REQUEST_EVENT,
    id: String(request.id),
    data: { request_id: request.id, service: toAgentServiceConfigDto(service) },
  };
}
