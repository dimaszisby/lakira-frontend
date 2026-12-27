"use client";

import { useCallback, useMemo, useState } from "react";

import { usePageSearchParams } from "@/hooks/usePageSearchParams";
import { useRouteSync } from "@/hooks/useRouteSync";
import type { QueryParams } from "@/lib/routes";
import { metricRoutes } from "@/lib/routes";

import type { MetricLogListSearchParams } from "./listSearchParams";
import {
  DEFAULT_METRIC_LOG_LIST_PARAMS,
  parseMetricLogSearchParams,
  serializeMetricLogSearchParams,
} from "./listSearchParams";

export const useMetricLogSearchState = (
  metricId: string,
  initial: MetricLogListSearchParams = DEFAULT_METRIC_LOG_LIST_PARAMS,
) => {
  const [initialParams] = useState(initial);
  const searchParams = usePageSearchParams(metricRoutes.logs(metricId));

  const params = useMemo(() => {
    if (!searchParams) return initialParams;
    // What the address leaves out is the default, not what the page was opened with (#358).
    return parseMetricLogSearchParams(searchParams);
  }, [initialParams, searchParams]);

  const logsHrefBuilder = useCallback(
    (query: QueryParams) => metricRoutes.logs(metricId, query),
    [metricId],
  );

  const syncLogParams = useRouteSync<MetricLogListSearchParams>({
    serialize: serializeMetricLogSearchParams,
    buildHref: logsHrefBuilder,
  });

  const replaceParams = useCallback(
    (next: MetricLogListSearchParams) => {
      syncLogParams(next, { scroll: false });
    },
    [syncLogParams],
  );

  return { params, replaceParams };
};
