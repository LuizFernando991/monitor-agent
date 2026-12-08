import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createAgent } from "../api/agents.api";
import { queryKeys } from "../api/query-keys";

export function useCreateAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createAgent,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.agents }),
  });
}
