import { useMutation, useQueryClient } from "@tanstack/react-query";

import { invalidateDashboardVisualizations } from "@/features/data-visualizations/cache";
import { invalidateMetricCategoryLists } from "@/features/metric-categories/cache";
import { useOrganizationId } from "@/features/organizations/context";

import { invalidateMetricLists } from "../cache";
import { createMetric } from "../metric.api";
import type { CreateMetricRequestDTO, MetricResponseDTO } from "../metric.dto";

export function useCreateMetric(
  onSuccess?: (created: MetricResponseDTO) => void,
  onError?: (error: Error) => void,
) {
  const qc = useQueryClient();
  const organizationId = useOrganizationId();
  const { mutateAsync, isError, isSuccess, error, isPending } = useMutation<
    MetricResponseDTO,
    Error,
    CreateMetricRequestDTO
  >({
    mutationFn: (metric) => createMetric(metric),
    onSuccess: async (created) => {
      await Promise.all([
        invalidateMetricLists(qc, organizationId),
        invalidateMetricCategoryLists(qc, organizationId),
        invalidateDashboardVisualizations(qc, organizationId),
      ]);

      // Optional: optimistic stitch into the *current* first page if you want:
      // qc.setQueryData(metricsKeys.list(organizationId, { page: 1, limit: 20, sortBy: "createdAt", sortOrder: "DESC" }), (old: any) => ...);

      onSuccess?.(created);
    },
    onError,
  });

  return { createMetric: mutateAsync, isError, isSuccess, error, isPending };
}
