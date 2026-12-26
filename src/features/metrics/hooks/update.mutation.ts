import type { QueryKey } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { invalidateDashboardVisualizations } from "@/features/data-visualizations/cache";
import { invalidateMetricCategoryLists } from "@/features/metric-categories/cache";
import { useOrganizationId } from "@/features/organizations/context";

import {
  invalidateMetricDetail,
  invalidateMetricLists,
  patchMetricHeaderOptimistic,
} from "../cache";
import { metricsKeys } from "../keys";
import { updateMetric } from "../metric.api";
import type { MetricResponseDTO, UpdateMetricRequestDTO } from "../metric.dto";
import type { MetricDetailCompositeVM, MetricHeaderVM } from "../view-models";

type Vars = {
  metricId: string;
  metric: UpdateMetricRequestDTO;
};

type Ctx = { key: QueryKey; prev?: MetricDetailCompositeVM };

export function useUpdateMetric(
  onSuccess?: (updated: MetricResponseDTO) => void,
  onErrorCb?: (error: Error) => void,
) {
  const qc = useQueryClient();
  const organizationId = useOrganizationId();

  const { mutateAsync, isError, isSuccess, error, isPending } = useMutation<
    MetricResponseDTO,
    Error,
    Vars,
    Ctx
  >({
    mutationFn: (vars) => updateMetric(vars),
    // optimistic patch
    onMutate: async ({ metricId, metric }) => {
      await qc.cancelQueries({
        queryKey: metricsKeys.detailByIdRoot(organizationId, metricId),
      });

      const patch: Partial<
        Pick<MetricHeaderVM, "name" | "defaultUnit" | "isPublic" | "description">
      > = {
        name: metric.name,
        defaultUnit: metric.defaultUnit,
        isPublic: metric.isPublic,
        description: metric.description,
      };

      return patchMetricHeaderOptimistic(qc, organizationId, metricId, patch); // return context for rollback
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData<MetricDetailCompositeVM>(ctx.key, ctx.prev);
      }
      onErrorCb?.(err);
    },
    onSettled: async (_data, _err, vars) => {
      await Promise.all([
        invalidateMetricDetail(qc, organizationId, vars.metricId),
        invalidateMetricLists(qc, organizationId),
        invalidateMetricCategoryLists(qc, organizationId),
        invalidateDashboardVisualizations(qc, organizationId),
      ]);
    },
    // (Optional) Setup for a success callback for UI toasts
    onSuccess: (updated) => {
      onSuccess?.(updated);
    },
  });

  return { updateMetric: mutateAsync, isError, isSuccess, error, isPending };
}
