import type { Agent } from "../types/api.types";
import { apiRequest } from "./http";

export function fetchAgents(): Promise<Agent[]> {
  return apiRequest<Agent[]>("/api/agents");
}
