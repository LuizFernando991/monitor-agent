import type { SummaryProps } from "../types/components.types";

export function Summary({ agents, services }: SummaryProps) {
  const count = (availability: string) => services.filter((service) => service.availability === availability).length;
  const runningAgents = agents.filter((agent) => agent.status === "running").length;

  const items = [
    { label: "Online", value: count("online"), tone: "online" },
    { label: "Offline", value: count("offline"), tone: "offline" },
    { label: "Pausados", value: count("paused"), tone: "paused" },
    { label: "Agente parado", value: count("agent_stopped"), tone: "agent_stopped" },
    { label: "Agentes rodando", value: `${runningAgents}/${agents.length}`, tone: "neutral" },
  ];

  return (
    <div className="summary">
      {items.map((item) => (
        <div key={item.label} className={`summary__item summary__item--${item.tone}`}>
          <span className="summary__value">{item.value}</span>
          <span className="summary__label">{item.label}</span>
        </div>
      ))}
    </div>
  );
}
