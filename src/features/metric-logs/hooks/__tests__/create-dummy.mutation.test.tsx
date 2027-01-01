import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";

import { vizKeys } from "@/features/data-visualizations/keys";
import type { VizQuery } from "@/features/data-visualizations/types";
import { OrganizationProvider } from "@/features/organizations/context";
import { createTestQueryClient, TEST_ORGANIZATION_ID } from "@/src/test-utils/renderWithProviders";

import { useCreateMetricLogDummy } from "../create-dummy.mutation";

jest.mock("../../api", () => ({
  createMetricLogDummy: jest.fn().mockResolvedValue({ jobId: "job-1" }),
  // The metric's logs before the request, and after it.
  getMetricLogsListViaCursor: jest
    .fn()
    .mockResolvedValueOnce({ totalCount: 0 })
    .mockResolvedValue({ totalCount: 5 }),
}));

const OTHER_ORGANIZATION_ID = "other-org-00000000-0000-4000-8000-000000000000";
const METRIC_ID = "metric-1";
const OTHER_METRIC_ID = "metric-2";
const QUERY: VizQuery = { last: "7d", bucket: "1d" };

/** Adding, changing and deleting a log refreshed the metric's own chart, and this did not (#436). */
it("marks only this metric's chart stale, and only in the open organization", async () => {
  const qc = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <OrganizationProvider organizationId={TEST_ORGANIZATION_ID}>{children}</OrganizationProvider>
    </QueryClientProvider>
  );
  const charts = [
    vizKeys.byMetric(TEST_ORGANIZATION_ID, METRIC_ID, QUERY),
    vizKeys.byMetric(TEST_ORGANIZATION_ID, OTHER_METRIC_ID, QUERY),
    vizKeys.byMetric(OTHER_ORGANIZATION_ID, METRIC_ID, QUERY),
  ];
  charts.forEach((key) => qc.setQueryData(key, { seeded: true }));
  const { result } = renderHook(() => useCreateMetricLogDummy(), { wrapper });

  await act(() => result.current.createMetricLogDummy({ metricId: METRIC_ID, count: 5 }));

  expect(charts.map((key) => qc.getQueryState(key)?.isInvalidated)).toEqual([true, false, false]);
});
