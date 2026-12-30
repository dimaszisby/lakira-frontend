import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useOrganizationId } from "@/features/organizations/context";
import type {
  GenerateDummyMetricCategoriesRequestDTO,
  MetricCategoryResponseDTO,
} from "@/types/dtos/metric-category.dto";

import { createMetricCategoryDummy } from "../api";
import { invalidateMetricCategoryLists } from "../cache";

export const useCreateMetricCategoryDummy = (
  onSuccess?: (created: MetricCategoryResponseDTO[]) => void,
  onError?: (error: Error) => void,
) => {
  const qc = useQueryClient();
  const organizationId = useOrganizationId();
  const { mutateAsync, isError, isSuccess, error, isPending } = useMutation<
    MetricCategoryResponseDTO[],
    Error,
    GenerateDummyMetricCategoriesRequestDTO
  >({
    mutationFn: (payload) => createMetricCategoryDummy(payload),
    onSuccess: async (created) => {
      await invalidateMetricCategoryLists(qc, organizationId);
      onSuccess?.(created);
    },
    onError,
  });

  return {
    createCategoryDummy: mutateAsync,
    onSuccess,
    onError,
    isError,
    isSuccess,
    error,
    isPending,
  };
};
