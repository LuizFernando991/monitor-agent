import { useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../api/query-keys";
import { createService, deleteService, updateService } from "../api/services.api";
import type { UpdateServiceVariables } from "../types/forms.types";

function useInvalidateServices() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.services });
}

export function useCreateService() {
  const invalidateServices = useInvalidateServices();
  return useMutation({ mutationFn: createService, onSuccess: invalidateServices });
}

export function useUpdateService() {
  const invalidateServices = useInvalidateServices();
  return useMutation({
    mutationFn: ({ id, changes }: UpdateServiceVariables) => updateService(id, changes),
    onSuccess: invalidateServices,
  });
}

export function useDeleteService() {
  const invalidateServices = useInvalidateServices();
  return useMutation({ mutationFn: deleteService, onSuccess: invalidateServices });
}
