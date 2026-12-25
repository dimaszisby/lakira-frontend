import { useOrganizationId } from "@/features/organizations/context";
import { useCursorPageQuery } from "@/lib/cursor/useCursorPageQuery";
import { makePageItemsSelect } from "@/utils/cursor/page-map";

import { listMetricCategories } from "../api";
import { metricCategoriesKeys } from "../keys";
import { toVM } from "../mappers";
import type { MetricCategoryFilter, MetricCategorySortParam } from "../sort";

const selectItems = makePageItemsSelect(toVM);

export function useMetricCategoryListCursorPagination(params: {
  limit: number;
  sort: MetricCategorySortParam;
  q?: string;
  filter?: MetricCategoryFilter;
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
      metricCategoriesKeys.cursor.pages(organizationId, {
        limit,
        sort,
        q,
        filter,
        page: number,
        includeTotal: true,
      }),
    load: (after) => listMetricCategories({ limit, sort, q, filter, after, includeTotal: true }),
    select: selectItems,
    enabled,
  });
}
