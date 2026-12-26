import type { QueryKey } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { invalidateDashboardVisualizations } from "@/features/data-visualizations/cache";
import { invalidateMetricCategoryLists } from "@/features/metric-categories/cache";
import { useOrganizationId } from "@/features/organizations/context";

import { invalidateMetricLists, removeMetricDetail } from "../cache";
import { metricsKeys } from "../keys";
import { deleteMetric } from "../metric.api";
import type { MetricResponseDTO } from "../metric.dto";

type DeleteCtx = {
  // Temp snapshot all detail variants for restoration
  details: Array<{ key: QueryKey; prev: unknown }>;
};

export function useDeleteMetric(
  onSuccess?: (deletedId: string) => void,
  onErrorCb?: (error: Error) => void,
) {
  const qc = useQueryClient();
  const organizationId = useOrganizationId();
  const { mutateAsync, isError, isSuccess, error, isPending } = useMutation<
    MetricResponseDTO, // TData
    Error, // TError
    string, // TVariables (metricId)
    DeleteCtx // TContext
  >({
    mutationFn: (metricId) => deleteMetric(metricId),
    // Optimistic delete
    onMutate: async (metricId) => {
      await qc.cancelQueries({
        queryKey: metricsKeys.detailByIdRoot(organizationId, metricId),
      });

      const details = qc
        .getQueriesData({ queryKey: metricsKeys.detailByIdRoot(organizationId, metricId) })
        .map(([key, prev]) => {
          qc.setQueryData(key, undefined); // Temp clearing
          return { key, prev };
        });

      return { details };
    },
    onError: (err, _metricId, ctx) => {
      ctx?.details.forEach(({ key, prev }) => {
        qc.setQueryData(key, prev);
      });
      onErrorCb?.(err);
    },
    onSuccess: (_void, metricId) => {
      removeMetricDetail(qc, organizationId, metricId);
      onSuccess?.(metricId);
    },
    onSettled: async () => {
      await Promise.all([
        invalidateMetricLists(qc, organizationId),
        invalidateMetricCategoryLists(qc, organizationId),
        invalidateDashboardVisualizations(qc, organizationId),
      ]);
    },
  });

  return { deleteMetric: mutateAsync, isError, isSuccess, error, isPending };
}
