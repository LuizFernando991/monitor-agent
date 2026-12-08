import type { Service } from "../../../generated/prisma/client.js";

export function toAgentServiceConfigDto(service: Pick<Service, "id" | "name" | "host" | "port" | "intervalSeconds">) {
  return {
    id: service.id,
    name: service.name,
    host: service.host,
    port: service.port,
    interval_seconds: service.intervalSeconds,
  };
}
