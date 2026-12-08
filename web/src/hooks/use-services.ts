import { useQuery } from "@tanstack/react-query";
import { POLLING_INTERVAL_MS, queryKeys } from "../api/query-keys";
import { fetchServices } from "../api/services.api";

export function useServices() {
  return useQuery({
    queryKey: queryKeys.services,
    queryFn: fetchServices,
    refetchInterval: POLLING_INTERVAL_MS,
  });
}
