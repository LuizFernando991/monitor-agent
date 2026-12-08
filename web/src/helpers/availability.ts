import type { AgentStatus, Availability } from "../types/api.types";

export const availabilityLabels: Record<Availability, string> = {
  online: "Online",
  offline: "Offline",
  paused: "Pausado",
  agent_stopped: "Agente parado",
  unknown: "Sem dados",
};

export const agentStatusLabels: Record<AgentStatus, string> = {
  running: "Rodando",
  stopped: "Parado",
};
