export type AgentEvent = {
  type: string;
  id: string;
  data: unknown;
};

export type AgentEventListener = (event: AgentEvent) => void;
