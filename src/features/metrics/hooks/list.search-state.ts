"use client";

import { useCallback, useMemo, useState } from "react";

import { usePageSearchParams } from "@/hooks/usePageSearchParams";
import { useRouteSync } from "@/hooks/useRouteSync";
import type { QueryParams } from "@/lib/routes";
import { metricRoutes } from "@/lib/routes";

import type { MetricListSearchParams } from "../listSearchParams";
import { parseMetricListSearchParams, serializeMetricListParams } from "../listSearchParams";

export const useMetricListSearchState = (initial: MetricListSearchParams) => {
  const [initialParams] = useState(initial);
  const searchParams = usePageSearchParams(metricRoutes.list());

  const params = useMemo(() => {
    if (!searchParams) return initialParams;
    // What the address leaves out is the default, not what the page was opened with (#358).
    return parseMetricListSearchParams(searchParams);
  }, [initialParams, searchParams]);

  const buildListHref = useCallback((query: QueryParams) => metricRoutes.list(query), []);
  const syncListParams = useRouteSync<MetricListSearchParams>({
    serialize: serializeMetricListParams,
    buildHref: buildListHref,
  });

  const replaceParams = useCallback(
    (next: MetricListSearchParams) => {
      syncListParams(next, { scroll: false });
    },
    [syncListParams],
  );

  return { params, replaceParams };
};
