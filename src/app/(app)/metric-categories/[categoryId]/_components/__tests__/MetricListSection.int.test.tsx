import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import MetricListSection from "@/app/(app)/metric-categories/[categoryId]/_components/MetricListSection";
import type { MetricListSearchParams } from "@/features/metrics/listSearchParams";
import { DEFAULT_METRIC_LIST_PARAMS } from "@/features/metrics/listSearchParams";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";
import { Toaster } from "@/ui/Toaster";

const FIXED_TIMESTAMP = "2026-02-18T08:00:00.000Z";
const EMPTY_TITLE = "No metrics in this category yet";
const CREATE = "Create a metric";
const MORE_ACTIONS = "More actions";
const NEW_METRIC = "/metric-categories/cat-1/metrics/new";

const LISTED_METRIC = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Body Weight",
  defaultUnit: "kg",
  description: "Weekly body weight tracking",
  isPublic: false,
  originalMetricId: null,
  category: { id: "cat-1", name: "Wellness", icon: "🔥", color: "#E897A3" },
  logCount: 12,
  goalType: "incremental",
  createdAt: FIXED_TIMESTAMP,
  updatedAt: FIXED_TIMESTAMP,
};

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockPrefetch = jest.fn();

// The address's search parameters, which a list reads its mode, search, sort and page from.
let mockSearch = "";

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    prefetch: mockPrefetch,
  }),
  usePathname: () => "/metric-categories/cat-1",
  useSearchParams: () => new URLSearchParams(mockSearch),
  useParams: () => ({
    categoryId: "cat-1",
  }),
}));

const initialParams: MetricListSearchParams = {
  ...DEFAULT_METRIC_LIST_PARAMS,
  mode: "pages",
};

const metricsAnswer = (items: Array<Record<string, unknown>>, totalCount = items.length) =>
  HttpResponse.json({
    status: "success",
    message: "Metrics fetched",
    data: {
      items,
      nextCursor: null,
      sort: "-createdAt",
      limit: 20,
      q: "",
      totalCount,
    },
  });

function mockMetricsCursorResponse(items: Array<Record<string, unknown>>, totalCount: number) {
  return http.get("/api/proxy/metrics", () => metricsAnswer(items, totalCount));
}

describe("MetricListSection integration", () => {
  beforeEach(() => {
    mockSearch = "";
    mockPush.mockReset();
    mockReplace.mockReset();
    mockPrefetch.mockReset();
  });

  it("shows empty state when category has no metrics", async () => {
    server.use(mockMetricsCursorResponse([], 0));

    renderWithProviders(<MetricListSection initialParams={initialParams} />);

    expect(await screen.findByRole("heading", { name: EMPTY_TITLE })).toBeInTheDocument();
    expect(screen.getByText("Create a metric and it shows up here.")).toBeInTheDocument();
  });

  it("opens the create-metric form from the empty category", async () => {
    const user = userEvent.setup();
    server.use(mockMetricsCursorResponse([], 0));

    renderWithProviders(<MetricListSection initialParams={initialParams} />);
    await user.click(await screen.findByRole("button", { name: CREATE }));

    expect(mockPush).toHaveBeenCalledWith(NEW_METRIC);
    // The empty list's button is gone once a metric is saved, so the dialog gives the focus back to
    // the one that stays, as on the Metrics page (#330).
    expect(screen.getByRole("button", { name: "Add Metric" })).toHaveFocus();
  });

  it("does not call the category empty when a search finds nothing", async () => {
    server.use(mockMetricsCursorResponse([], 0));

    mockSearch = "q=sleep";
    renderWithProviders(<MetricListSection initialParams={{ ...initialParams, q: "sleep" }} />);

    expect(await screen.findByRole("heading", { name: "No metrics found" })).toBeInTheDocument();
    expect(screen.getByText(/nothing matches “sleep”/i)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: EMPTY_TITLE })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: CREATE })).not.toBeInTheDocument();
  });

  it("renders fetched metrics and prefetches detail on hover", async () => {
    const user = userEvent.setup();
    server.use(mockMetricsCursorResponse([LISTED_METRIC], 1));

    renderWithProviders(<MetricListSection initialParams={initialParams} />);

    const metricCard = await screen.findByRole("button", { name: /open metric body weight/i });

    await user.hover(metricCard);

    await waitFor(() => {
      expect(mockPrefetch).toHaveBeenCalledWith(`/metrics/${LISTED_METRIC.id}`);
    });
  });

  it("navigates to metric routes from CTA and row click", async () => {
    const user = userEvent.setup();
    server.use(mockMetricsCursorResponse([LISTED_METRIC], 1));

    renderWithProviders(<MetricListSection initialParams={initialParams} />);

    await user.click(screen.getByRole("button", { name: /add metric/i }));
    expect(mockPush).toHaveBeenLastCalledWith(NEW_METRIC);

    await user.click(await screen.findByRole("button", { name: /open metric body weight/i }));
    expect(mockPush).toHaveBeenLastCalledWith(`/metrics/${LISTED_METRIC.id}`);
  });

  // Over the category's page, and not over the metric's own (#344).
  it("edits a metric without leaving the category", async () => {
    const user = userEvent.setup();
    server.use(mockMetricsCursorResponse([LISTED_METRIC], 1));

    renderWithProviders(<MetricListSection initialParams={initialParams} />);
    await user.click(await screen.findByRole("button", { name: MORE_ACTIONS }));
    await user.click(screen.getByRole("button", { name: "Edit" }));

    expect(mockPush).toHaveBeenLastCalledWith(
      `/metric-categories/cat-1/metrics/${LISTED_METRIC.id}`,
    );
  });

  // The infinite mode draws a list of its own, so both modes are checked (#366).
  it.each(["pages", "scroll"] as const)("deletes a metric from its card, in %s", async (mode) => {
    const user = userEvent.setup();
    const deleted: string[] = [];
    mockSearch = `mode=${mode}`;
    server.use(
      http.get("/api/proxy/metrics", () =>
        metricsAnswer(deleted.length > 0 ? [] : [LISTED_METRIC]),
      ),
      http.delete("/api/proxy/metrics/:id", ({ params }) => {
        deleted.push(String(params.id));
        return HttpResponse.json({ status: "success", message: "ok", data: LISTED_METRIC });
      }),
    );

    renderWithProviders(<MetricListSection initialParams={{ ...initialParams, mode }} />);
    await user.click(await screen.findByRole("button", { name: MORE_ACTIONS }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("heading", { name: EMPTY_TITLE })).toBeInTheDocument();
    expect(deleted).toEqual([LISTED_METRIC.id]);
  });

  it("says why a metric could not be deleted, and keeps it", async () => {
    const refusal = "This metric still has logs and cannot be deleted";
    const user = userEvent.setup();
    server.use(
      mockMetricsCursorResponse([LISTED_METRIC], 1),
      http.delete("/api/proxy/metrics/:id", () =>
        HttpResponse.json({ status: "error", message: refusal }, { status: 409 }),
      ),
    );

    render(<Toaster />);
    const { container } = renderWithProviders(<MetricListSection initialParams={initialParams} />);
    await user.click(await screen.findByRole("button", { name: MORE_ACTIONS }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(refusal);
    expect(screen.getByRole("button", { name: /open metric body weight/i })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no critical accessibility violations on empty-state view", async () => {
    server.use(mockMetricsCursorResponse([], 0));

    const { container } = renderWithProviders(<MetricListSection initialParams={initialParams} />);
    await screen.findByRole("heading", { name: EMPTY_TITLE });

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});
