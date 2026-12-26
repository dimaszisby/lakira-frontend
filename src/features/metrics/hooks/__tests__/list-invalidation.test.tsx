import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";

import { metricCategoriesKeys } from "@/features/metric-categories/keys";
import { OrganizationProvider } from "@/features/organizations/context";
import { createTestQueryClient, TEST_ORGANIZATION_ID } from "@/src/test-utils/renderWithProviders";

import { useCreateMetric } from "../create.mutation";
import { useCreateMetricDummy } from "../create-dummy.mutation";
import { useDeleteMetric } from "../delete.mutation";
import { useUpdateMetric } from "../update.mutation";

/**
 * A category's row says how many metrics it has, so adding, moving or deleting a metric changes the
 * category lists: the Categories page and the category picker. They kept the old number for up to
 * 30 seconds (#368).
 *
 * The API is mocked: what is under test is what the hook does once the call
 * succeeds, not what it sends.
 */
jest.mock("../../metric.api", () => ({
  createMetric: jest.fn().mockResolvedValue({ id: "metric-1" }),
  createMetricDummy: jest.fn().mockResolvedValue([]),
  updateMetric: jest.fn().mockResolvedValue({ id: "metric-1" }),
  deleteMetric: jest.fn().mockResolvedValue(undefined),
}));

const OTHER_ORGANIZATION_ID = "other-org-00000000-0000-4000-8000-000000000000";
const METRIC_ID = "metric-1";

const categoryPage = (organizationId: string) =>
  metricCategoriesKeys.cursor.pages(organizationId, { limit: 20, sort: "-createdAt", page: 1 });
const categoryPicker = (organizationId: string) =>
  metricCategoriesKeys.cursor.infinite(organizationId, { limit: 15, sort: "-metricCount" });

describe("metric mutations and the category lists", () => {
  const qc = createTestQueryClient();

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <OrganizationProvider organizationId={TEST_ORGANIZATION_ID}>{children}</OrganizationProvider>
    </QueryClientProvider>
  );

  const staleLists = (organizationId: string) =>
    [categoryPage(organizationId), categoryPicker(organizationId)].map(
      (key) => qc.getQueryState(key)?.isInvalidated,
    );

  beforeEach(() => {
    for (const organizationId of [TEST_ORGANIZATION_ID, OTHER_ORGANIZATION_ID]) {
      qc.setQueryData(categoryPage(organizationId), { seeded: true });
      qc.setQueryData(categoryPicker(organizationId), { seeded: true });
    }
  });

  afterEach(() => qc.clear());

  const expectOnlyThisOrganizationStale = () => {
    expect(staleLists(TEST_ORGANIZATION_ID)).toEqual([true, true]);
    expect(staleLists(OTHER_ORGANIZATION_ID)).toEqual([false, false]);
  };

  it("marks the category lists stale when a metric is created", async () => {
    const { result } = renderHook(() => useCreateMetric(), { wrapper });

    await act(() => result.current.createMetric({} as never));

    expectOnlyThisOrganizationStale();
  });

  it("marks the category lists stale when dummy metrics are generated", async () => {
    const { result } = renderHook(() => useCreateMetricDummy(), { wrapper });

    await act(() => result.current.createMetricDummy({} as never));

    expectOnlyThisOrganizationStale();
  });

  it("marks the category lists stale when a metric is updated", async () => {
    const { result } = renderHook(() => useUpdateMetric(), { wrapper });

    await act(() => result.current.updateMetric({ metricId: METRIC_ID, metric: {} as never }));

    expectOnlyThisOrganizationStale();
  });

  it("marks the category lists stale when a metric is deleted", async () => {
    const { result } = renderHook(() => useDeleteMetric(), { wrapper });

    await act(() => result.current.deleteMetric(METRIC_ID));

    expectOnlyThisOrganizationStale();
  });
});
