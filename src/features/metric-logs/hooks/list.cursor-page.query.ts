import { useOrganizationId } from "@/features/organizations/context";
import { useCursorPageQuery } from "@/lib/cursor/useCursorPageQuery";
import { makePageItemsSelect } from "@/utils/cursor/page-map";

import { getMetricLogsListViaCursor } from "../api";
import { metricLogsKeys } from "../keys";
import { toMetricLogVM } from "../mappers";
import type { MetricLogFilter, MetricLogSortParam } from "../sort";

const selectItems = makePageItemsSelect(toMetricLogVM);

export function useMetricLogListCursorPage(params: {
  limit: number;
  sort: MetricLogSortParam;
  q?: string;
  filter?: MetricLogFilter;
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
      metricLogsKeys.cursor.pages(organizationId, {
        limit,
        sort,
        q,
        filter,
        page: number,
        includeTotal: true,
      }),
    load: (after) =>
      getMetricLogsListViaCursor({ limit, sort, q, filter, after, includeTotal: true }),
    select: selectItems,
    enabled,
  });
}
