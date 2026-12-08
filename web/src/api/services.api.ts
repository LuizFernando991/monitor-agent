import type { Service } from "../types/api.types";
import { apiRequest } from "./http";

export function fetchServices(): Promise<Service[]> {
  return apiRequest<Service[]>("/api/services");
}
