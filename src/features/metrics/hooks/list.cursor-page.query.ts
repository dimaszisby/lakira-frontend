import { useOrganizationId } from "@/features/organizations/context";
import { useCursorPageQuery } from "@/lib/cursor/useCursorPageQuery";
import { httpStatusFrom } from "@/services/api/http-status";
import { makePageItemsSelect } from "@/utils/cursor/page-map";

import { metricsKeys } from "../keys";
import { toMetricPreviewVM } from "../mappers";
import { getMetricLibraryViaCursor } from "../metric.api";
import type { MetricFilterViaCursor, MetricSortParamViaCursor } from "../sort";

const selectItems = makePageItemsSelect(toMetricPreviewVM);

export function useMetricsListPaginationViaCursor(params: {
  limit: number;
  sort: MetricSortParamViaCursor;
  q?: string;
  filter?: MetricFilterViaCursor;
  /** The page the address names. */
  page?: number;
  enabled: boolean;
}) {
  const organizationId = useOrganizationId();
  const { limit, sort, q, filter, page, enabled } = params;

  return useCursorPageQuery({
    page,
    limit,
    keyOf: (number) =>
      metricsKeys.cursor.pages(organizationId, {
        limit,
        sort,
        q,
        filter,
        page: number,
        includeTotal: true,
      }),
    load: (after) =>
      getMetricLibraryViaCursor({ limit, sort, q, filter, after, includeTotal: true }),
    select: selectItems,
    retry: (count, err) => {
      const status = httpStatusFrom(err);
      if (status && status < 500 && status !== 429) return false;
      return count < 2;
    },
    enabled,
  });
}
