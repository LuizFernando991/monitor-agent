import type { CheckRequest, Service } from "../types/api.types";

export function describeManualCheck(request: CheckRequest): string {
  if (request.status === "expired") return "o agente não respondeu a tempo";
  if (request.status === "pending" || !request.result) return "verificando…";
  if (request.result.available) return `online em ${request.result.latency_ms}ms`;
  return `offline · ${request.result.error ?? "sem resposta"}`;
}

export function manualCheckTone(request: CheckRequest): "online" | "offline" | "warn" {
  if (request.status === "expired") return "warn";
  return request.result?.available ? "online" : "offline";
}

export function manualCheckUnavailableReason(service: Service): string | null {
  if (service.paused) return "Retome a coleta para verificar agora";
  if (service.agent.status === "stopped") return "O agente está parado";
  return null;
}
