import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  invalidateDashboardVisualizations,
  invalidateMetricVisualization,
} from "@/features/data-visualizations/cache";
import { invalidateMetricLists } from "@/features/metrics/cache";
import { useOrganizationId } from "@/features/organizations/context";
import type { GenerateDummyMetricLogsRequestDTO } from "@/types/dtos/metric-log.dto";

import { createMetricLogDummy, getMetricLogsListViaCursor } from "../api";
import { invalidateLogLists } from "../cache";

const CHECK_EVERY_MS = 1000;
const LAST_CHECK = 10;

const countLogs = async (metricId: string) => {
  const page = await getMetricLogsListViaCursor({
    limit: 1,
    filter: { metricId },
    includeTotal: true,
  });
  return page.totalCount ?? 0;
};

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * With its queue on, the backend writes the logs after it has answered, and has no address that says
 * when it is done. So this counts the metric's logs until there are more than before (#436).
 *
 * Returns whether they came. A count that fails is one without news: the request was accepted, so its
 * error would read as a refusal.
 */
const createAndWait = async (payload: GenerateDummyMetricLogsRequestDTO): Promise<boolean> => {
  const before = await countLogs(payload.metricId);
  await createMetricLogDummy(payload);

  for (let check = 0; check <= LAST_CHECK; check += 1) {
    if (check > 0) await wait(CHECK_EVERY_MS);
    const count = await countLogs(payload.metricId).catch(() => before);
    if (count > before) return true;
  }
  return false;
};

export function useCreateMetricLogDummy(onSuccess?: () => void, onError?: (error: Error) => void) {
  const qc = useQueryClient();
  const organizationId = useOrganizationId();
  const { mutateAsync, data, isError, isSuccess, error, isPending } = useMutation<
    boolean,
    Error,
    GenerateDummyMetricLogsRequestDTO
  >({
    mutationFn: createAndWait,
    onSuccess: async (_, { metricId }) => {
      await Promise.all([
        invalidateLogLists(qc, organizationId),
        invalidateMetricVisualization(qc, organizationId, metricId),
        invalidateDashboardVisualizations(qc, organizationId),
        // Each metrics list row carries its metric's log count.
        invalidateMetricLists(qc, organizationId),
      ]);
      onSuccess?.();
    },
    onError,
  });

  return {
    createMetricLogDummy: mutateAsync,
    /** The backend accepted the request, but the logs had not come when the waiting ended. */
    isLate: data === false,
    isError,
    isSuccess,
    error,
    isPending,
  };
}
