import type { Service } from "../types/api.types";
import type { CreateServiceFormValues, UpdateServiceChanges } from "../types/forms.types";
import { apiRequest } from "./http";

export function fetchServices(): Promise<Service[]> {
  return apiRequest<Service[]>("/api/services");
}

export function createService(values: CreateServiceFormValues): Promise<Service> {
  return apiRequest<Service>("/api/services", { method: "POST", body: JSON.stringify(values) });
}

export function updateService(id: number, changes: UpdateServiceChanges): Promise<Service> {
  return apiRequest<Service>(`/api/services/${id}`, { method: "PATCH", body: JSON.stringify(changes) });
}

export function deleteService(id: number): Promise<void> {
  return apiRequest<void>(`/api/services/${id}`, { method: "DELETE" });
}
