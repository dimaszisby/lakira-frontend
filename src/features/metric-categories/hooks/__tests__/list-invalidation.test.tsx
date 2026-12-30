import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";

import { metricsKeys } from "@/features/metrics/keys";
import { OrganizationProvider } from "@/features/organizations/context";
import { createTestQueryClient, TEST_ORGANIZATION_ID } from "@/src/test-utils/renderWithProviders";

import { metricCategoriesKeys } from "../../keys";
import { useCreateMetricCategoryDummy } from "../create-dummy.mutation";
import { useDeleteMetricCategory } from "../delete.mutation";
import { useUpdateMetricCategory } from "../update.mutation";

/**
 * A metric's row carries its category's name, colour and icon, so renaming or deleting a category
 * changes the metric lists. They kept the old category for up to 30 seconds (#387). Creating one
 * does not: no metric belongs to it yet.
 *
 * The API is mocked: what is under test is what the hook does once the call
 * succeeds, not what it sends.
 */
jest.mock("../../api", () => ({
  createMetricCategoryDummy: jest.fn().mockResolvedValue([{ id: "category-2" }]),
  updateMetricCategory: jest.fn().mockResolvedValue({ id: "category-1" }),
  deleteMetricCategory: jest.fn().mockResolvedValue(undefined),
}));

const OTHER_ORGANIZATION_ID = "other-org-00000000-0000-4000-8000-000000000000";
const CATEGORY_ID = "category-1";
const NEWEST_FIRST = "-createdAt";

const metricPage = (organizationId: string) =>
  metricsKeys.cursor.pages(organizationId, { limit: 20, sort: NEWEST_FIRST, page: 1 });
const metricScroll = (organizationId: string) =>
  metricsKeys.cursor.infinite(organizationId, { limit: 20, sort: NEWEST_FIRST });

describe("metric-category mutations and the metric lists", () => {
  const qc = createTestQueryClient();

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <OrganizationProvider organizationId={TEST_ORGANIZATION_ID}>{children}</OrganizationProvider>
    </QueryClientProvider>
  );

  const staleLists = (organizationId: string) =>
    [metricPage(organizationId), metricScroll(organizationId)].map(
      (key) => qc.getQueryState(key)?.isInvalidated,
    );

  beforeEach(() => {
    for (const organizationId of [TEST_ORGANIZATION_ID, OTHER_ORGANIZATION_ID]) {
      qc.setQueryData(metricPage(organizationId), { seeded: true });
      qc.setQueryData(metricScroll(organizationId), { seeded: true });
    }
  });

  afterEach(() => qc.clear());

  const expectOnlyThisOrganizationStale = () => {
    expect(staleLists(TEST_ORGANIZATION_ID)).toEqual([true, true]);
    expect(staleLists(OTHER_ORGANIZATION_ID)).toEqual([false, false]);
  };

  it("marks the metric lists stale when a category is updated", async () => {
    const { result } = renderHook(() => useUpdateMetricCategory(), { wrapper });

    await act(() =>
      result.current.updateMetricCategory({ categoryId: CATEGORY_ID, category: {} as never }),
    );

    expectOnlyThisOrganizationStale();
  });

  it("marks the metric lists stale when a category is deleted", async () => {
    const { result } = renderHook(() => useDeleteMetricCategory(), { wrapper });

    await act(() => result.current.deleteMetricCategory(CATEGORY_ID));

    expectOnlyThisOrganizationStale();
  });
});

/**
 * "Add Dummy" left the Categories page as it was until it was loaded again (#389).
 */
describe("generating dummy categories and the category lists", () => {
  const qc = createTestQueryClient();

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <OrganizationProvider organizationId={TEST_ORGANIZATION_ID}>{children}</OrganizationProvider>
    </QueryClientProvider>
  );

  const categoryLists = (organizationId: string) => [
    metricCategoriesKeys.cursor.pages(organizationId, { limit: 20, sort: NEWEST_FIRST, page: 1 }),
    metricCategoriesKeys.cursor.infinite(organizationId, { limit: 20, sort: NEWEST_FIRST }),
  ];

  const staleLists = (organizationId: string) =>
    categoryLists(organizationId).map((key) => qc.getQueryState(key)?.isInvalidated);

  beforeEach(() => {
    for (const organizationId of [TEST_ORGANIZATION_ID, OTHER_ORGANIZATION_ID]) {
      for (const key of categoryLists(organizationId)) qc.setQueryData(key, { seeded: true });
    }
  });

  afterEach(() => qc.clear());

  it("marks this organization's category lists stale", async () => {
    const { result } = renderHook(() => useCreateMetricCategoryDummy(), { wrapper });

    await act(() => result.current.createCategoryDummy({ count: 5 }));

    expect(staleLists(TEST_ORGANIZATION_ID)).toEqual([true, true]);
    expect(staleLists(OTHER_ORGANIZATION_ID)).toEqual([false, false]);
  });

  it("hands back the created categories", async () => {
    const onSuccess = jest.fn();
    const { result } = renderHook(() => useCreateMetricCategoryDummy(onSuccess), { wrapper });

    await act(() => result.current.createCategoryDummy({ count: 5 }));

    expect(onSuccess).toHaveBeenCalledWith([{ id: "category-2" }]);
  });
});
