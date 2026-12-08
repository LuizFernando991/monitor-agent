import { EventEmitter } from "node:events";
import type { AgentEvent, AgentEventListener } from "./types/agent-events.types.js";

const emitter = new EventEmitter();
emitter.setMaxListeners(0);

function channelOf(agentId: number): string {
  return `agent:${agentId}`;
}

export function publishAgentEvent(agentId: number, event: AgentEvent): void {
  emitter.emit(channelOf(agentId), event);
}

export function subscribeAgentEvents(agentId: number, listener: AgentEventListener): () => void {
  emitter.on(channelOf(agentId), listener);
  return () => emitter.off(channelOf(agentId), listener);
}
