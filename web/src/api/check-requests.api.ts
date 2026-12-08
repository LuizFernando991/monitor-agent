import type { CheckRequest } from "../types/api.types";
import { apiRequest } from "./http";

export function requestManualCheck(serviceId: number): Promise<CheckRequest> {
  return apiRequest<CheckRequest>(`/api/services/${serviceId}/checks`, { method: "POST" });
}

export function fetchCheckRequest(id: number): Promise<CheckRequest> {
  return apiRequest<CheckRequest>(`/api/check-requests/${id}`);
}
