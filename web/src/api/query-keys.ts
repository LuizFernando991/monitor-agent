export const POLLING_INTERVAL_MS = 3000;
export const MANUAL_CHECK_POLLING_MS = 1000;

export const queryKeys = {
  agents: ["agents"] as const,
  services: ["services"] as const,
  checkRequest: (id: number) => ["check-requests", id] as const,
};
