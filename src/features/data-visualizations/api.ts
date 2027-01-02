import api from "@/src/services/api/api";
import { withApiErrorHandling } from "@/src/services/api/withApiErrorHandling";
import type ApiResponse from "@/types/generics/ApiResponse";
import { unwrap } from "@/types/generics/ApiResponse";

import type { DashboardVizResponse, VizQuery, VizResponse } from "./types";

const BASE = "/analytics";

// helper
function normalizeParams(query: VizQuery & { limit?: number }) {
  if ("last" in query) {
    return {
      last: query.last,
      bucket: query.bucket,
      tz: query.tz ?? "Asia/Jakarta",
      fill: query.fill ?? "none",
      ...(query.limit ? { limit: String(query.limit) } : {}),
    };
  }
  return {
    start: query.start,
    end: query.end,
    bucket: query.bucket,
    tz: query.tz ?? "Asia/Jakarta",
    fill: query.fill ?? "none",
    ...(query.limit ? { limit: String(query.limit) } : {}),
  };
}

type ApiRequestOptions = {
  signal?: AbortSignal;
  headers?: Record<string, string>;
};

export async function getMetricVisualization(
  metricId: string,
  query: VizQuery,
  opts: ApiRequestOptions = {},
): Promise<VizResponse> {
  return withApiErrorHandling(async () => {
    const params = normalizeParams(query);
    const url = `${BASE}/metrics/${metricId}`;

    const res = await api.get<ApiResponse<VizResponse>>(url, {
      params,
      signal: opts.signal,
      headers: opts.headers,
    });

    return unwrap(res);
  }, "fetchedSingularMetricAnalytics");
}

export async function getDashboardVisualizations(
  q: VizQuery & { limit?: number },
  opts: ApiRequestOptions = {},
) {
  return withApiErrorHandling(async () => {
    const params = normalizeParams(q);
    const url = `${BASE}/dashboard`;

    const res = await api.get<ApiResponse<DashboardVizResponse>>(url, {
      params,
      signal: opts.signal,
      headers: opts.headers,
    });

    return unwrap(res);
  }, "fetchedDashbordAnalytics");
}
