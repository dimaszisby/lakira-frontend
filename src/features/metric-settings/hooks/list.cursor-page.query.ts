import { useOrganizationId } from "@/features/organizations/context";
import { useCursorPageQuery } from "@/lib/cursor/useCursorPageQuery";
import { httpStatusFrom } from "@/services/api/http-status";
import { makePageItemsSelect } from "@/utils/cursor/page-map";

import { getMetricSettingsListViaCursor } from "../api";
import { metricSettingsKeys } from "../keys";
import { toMetricSettingsVM } from "../mappers";
import type { MetricSettingsFilter, MetricSettingsSortParam } from "../sort";

const selectItems = makePageItemsSelect(toMetricSettingsVM);

export function useMetricSettingsListCursorPage(params: {
  limit: number;
  sort: MetricSettingsSortParam;
  filter?: MetricSettingsFilter;
  /** The page the address names. */
  page?: number;
  enabled: boolean;
}) {
  const organizationId = useOrganizationId();
  const { limit, sort, filter, page, enabled } = params;

  return useCursorPageQuery({
    page,
    limit,
    keyOf: (number) =>
      metricSettingsKeys.cursor.pages(organizationId, {
        limit,
        sort,
        filter,
        page: number,
        includeTotal: true,
      }),
    load: (after) =>
      getMetricSettingsListViaCursor({ limit, sort, filter, after, includeTotal: true }),
    select: selectItems,
    retry: (count, err) => {
      const status = httpStatusFrom(err);
      if (status && status < 500 && status !== 429) return false;
      return count < 2;
    },
    enabled,
  });
}
