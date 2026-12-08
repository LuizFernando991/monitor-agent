import type { Agent, CreatedAgent } from "../types/api.types";
import type { CreateAgentFormValues } from "../types/forms.types";
import { apiRequest } from "./http";

export function fetchAgents(): Promise<Agent[]> {
  return apiRequest<Agent[]>("/api/agents");
}

export function createAgent(values: CreateAgentFormValues): Promise<CreatedAgent> {
  return apiRequest<CreatedAgent>("/api/agents", { method: "POST", body: JSON.stringify(values) });
}
