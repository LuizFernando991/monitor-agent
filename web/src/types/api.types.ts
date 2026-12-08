export type AgentStatus = "running" | "stopped";

export type Availability = "online" | "offline" | "paused" | "agent_stopped" | "unknown";

export type CollectionState = "active" | "paused";

export type Agent = {
  id: number;
  name: string;
  status: AgentStatus;
  last_seen_at: string | null;
  created_at: string;
};

export type CreatedAgent = Agent & {
  token: string;
};

export type CheckResult = {
  id: number;
  checked_at: string;
  received_at: string;
  available: boolean;
  latency_ms: number | null;
  error: string | null;
};

export type Service = {
  id: number;
  name: string;
  host: string;
  port: number;
  interval_seconds: number;
  paused: boolean;
  collection_state: CollectionState;
  availability: Availability;
  agent: { id: number; name: string; status: AgentStatus };
  last_check: CheckResult | null;
  recent_checks: CheckResult[];
  created_at: string;
  updated_at: string;
};

export type CheckRequestStatus = "pending" | "done" | "expired";

export type CheckRequest = {
  id: number;
  service_id: number;
  status: CheckRequestStatus;
  requested_at: string;
  completed_at: string | null;
  result: CheckResult | null;
};

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: {
      formErrors: string[];
      fieldErrors: Record<string, string[]>;
    };
  };
};
