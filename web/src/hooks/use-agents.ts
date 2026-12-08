import { useQuery } from "@tanstack/react-query";
import { fetchAgents } from "../api/agents.api";
import { POLLING_INTERVAL_MS, queryKeys } from "../api/query-keys";

export function useAgents() {
  return useQuery({
    queryKey: queryKeys.agents,
    queryFn: fetchAgents,
    refetchInterval: POLLING_INTERVAL_MS,
  });
}
