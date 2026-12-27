import type { ReactElement } from "react";

import MetricCategoriesPageClient from "@/app/(app)/metric-categories/_components/MetricCategoriesPageClient";
import MetricListSection from "@/app/(app)/metric-categories/[categoryId]/_components/MetricListSection";
import MetricsPageClient from "@/app/(app)/metrics/_components/MetricsPageClient";
import { MetricDetailProvider } from "@/app/(app)/metrics/[metricId]/_components/MetricDetailContext";
import MetricLogsClient from "@/app/(app)/metrics/[metricId]/logs/_components/MetricLogsClient";
import { parseCategoryListSearchParams } from "@/features/metric-categories/listSearchParams";
import { parseMetricLogSearchParams } from "@/features/metric-logs/listSearchParams";
import { parseMetricListSearchParams } from "@/features/metrics/listSearchParams";
import { metricCategoryRoutes, metricRoutes } from "@/lib/routes";
import { goTo } from "@/src/test-utils/movable-navigation";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

const AT = "2026-12-20T08:00:00.000Z";
const METRICS = "/api/proxy/metrics";

const metric = (id: string, name: string) => ({
  id,
  name,
  defaultUnit: "kg",
  description: null,
  isPublic: false,
  originalMetricId: null,
  category: null,
  logCount: 0,
  goalType: "incremental",
  createdAt: AT,
  updatedAt: AT,
});
const category = (id: string, name: string) => ({
  id,
  name,
  color: "#E897A3",
  icon: "🔥",
  metricCount: 1,
  createdAt: AT,
  updatedAt: AT,
});
const log = (id: string, logValue: number) => ({
  id,
  metricId: "metric-1",
  logValue,
  loggedAt: AT,
  type: "manual",
  createdAt: AT,
  updatedAt: AT,
});

export type ListCase = {
  list: string;
  /** The address of its page, without the search parameters. */
  path: string;
  endpoint: string;
  /** The list as its page renders it, from the address's search parameters. */
  render: (search: URLSearchParams) => ReactElement;
  /** Four rows, in order, and the text that each shows. */
  rows: [object, object, object, object];
  texts: [string, string, string, string];
  title: string;
  /** What a list says when it is empty, or when a search found nothing. */
  untrue: RegExp;
};

const metricRows: Pick<ListCase, "endpoint" | "rows" | "texts"> = {
  endpoint: METRICS,
  rows: [
    metric("m-1", "Weight"),
    metric("m-2", "Sleep"),
    metric("m-3", "Steps"),
    metric("m-4", "Water"),
  ],
  texts: ["Weight", "Sleep", "Steps", "Water"],
};

/** Every list that pages by cursor. They share their rules, so they share their suites. */
export const LISTS: ListCase[] = [
  {
    ...metricRows,
    list: "metrics",
    path: metricRoutes.list(),
    render: (search) => <MetricsPageClient initialParams={parseMetricListSearchParams(search)} />,
    title: "Your metrics couldn't be loaded",
    untrue: /no metrics (yet|found)/i,
  },
  {
    ...metricRows,
    list: "a category's metrics",
    // `movable-navigation` gives this id to `useParams`.
    path: metricCategoryRoutes.detail("cat-1"),
    render: (search) => <MetricListSection initialParams={parseMetricListSearchParams(search)} />,
    title: "This category's metrics couldn't be loaded",
    untrue: /no metrics (in this category|found)/i,
  },
  {
    list: "categories",
    path: metricCategoryRoutes.list(),
    endpoint: "/api/proxy/metric-categories",
    render: (search) => (
      <MetricCategoriesPageClient initialParams={parseCategoryListSearchParams(search)} />
    ),
    rows: [
      category("c-1", "Health"),
      category("c-2", "Fitness"),
      category("c-3", "Money"),
      category("c-4", "Home"),
    ],
    texts: ["Health", "Fitness", "Money", "Home"],
    title: "Your categories couldn't be loaded",
    untrue: /no categories (yet|found)/i,
  },
  {
    list: "logs",
    path: metricRoutes.logs("metric-1"),
    endpoint: "/api/proxy/metric-logs",
    render: (search) => (
      <MetricDetailProvider
        value={{
          metricId: "metric-1",
          header: { ...metric("metric-1", "Weight"), description: "" },
          settings: null,
        }}
      >
        <MetricLogsClient initialParams={parseMetricLogSearchParams(search)} />
      </MetricDetailProvider>
    ),
    rows: [log("l-1", 74), log("l-2", 81), log("l-3", 92), log("l-4", 103)],
    texts: ["74", "81", "92", "103"],
    title: "This metric's logs couldn't be loaded",
    untrue: /no logs (yet|found)/i,
  },
];

type Options = Parameters<typeof renderWithProviders>[1];

/**
 * Opens a list at an address, as its page does. The suite mocks `next/navigation` with
 * `movable-navigation`, so that the list can change the address too.
 */
export const openList = (
  { path, render }: ListCase,
  address: Record<string, string>,
  options?: Options,
) => {
  const search = new URLSearchParams(address);
  goTo(`${path}?${search.toString()}`);
  return renderWithProviders(render(search), options);
};
