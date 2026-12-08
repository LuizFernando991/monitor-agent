import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchCheckRequest, requestManualCheck } from "../api/check-requests.api";
import { MANUAL_CHECK_POLLING_MS, queryKeys } from "../api/query-keys";

export function useManualCheck(serviceId: number) {
  const queryClient = useQueryClient();
  const creation = useMutation({ mutationFn: requestManualCheck });
  const requestId = creation.data?.id ?? null;

  const tracking = useQuery({
    queryKey: queryKeys.checkRequest(requestId ?? 0),
    queryFn: async () => {
      const current = await fetchCheckRequest(requestId ?? 0);
      if (current.status !== "pending") await queryClient.invalidateQueries({ queryKey: queryKeys.services });
      return current;
    },
    enabled: requestId !== null,
    refetchInterval: (query) => (query.state.data?.status === "done" || query.state.data?.status === "expired" ? false : MANUAL_CHECK_POLLING_MS),
  });

  const current = tracking.data ?? creation.data ?? null;

  return {
    start: () => creation.mutate(serviceId),
    current,
    checking: creation.isPending || current?.status === "pending",
    error: creation.error ?? tracking.error,
  };
}
