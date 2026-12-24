import { QueryClient } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import DashboardContent from "@/app/(app)/dashboard/_components/DashboardContent";
import type { DashboardVizItem, DashboardVizResponse } from "@/features/data-visualizations/types";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockSearchParams = new URLSearchParams();
const DASHBOARD_ENDPOINT = "/api/proxy/analytics/dashboard";
const DASHBOARD_FETCHED_MESSAGE = "Dashboard fetched";
const METRICS_ENDPOINT = "/api/proxy/metrics";
const EMPTY_TITLE = "No metrics yet";
const CREATE_FIRST = "Create your first metric";
const REFUSAL = "Bad request";
const PLACEHOLDER = ".skeleton";
const HIDDEN_TITLE = "No dashboard metrics yet";
const HIDDEN_TEXT = /mark some metrics to show on the dashboard in their settings/i;

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
  usePathname: () => "/dashboard",
  useSearchParams: () => mockSearchParams,
}));

const dashboardMeta = {
  bucket: "1d" as const,
  tz: "Asia/Jakarta",
  range: {
    startISO: "2026-01-01T00:00:00.000Z",
    endISO: "2026-01-31T23:59:59.000Z",
  },
  count: 1,
  fallbackMetrics: 0,
  totalMetrics: 1,
} satisfies DashboardVizResponse["meta"];

const REQUESTED_RANGE = {
  bucket: "1d" as const,
  startISO: dashboardMeta.range.startISO,
  endISO: dashboardMeta.range.endISO,
};

const BODY_WEIGHT = "Body Weight";

const dashboardItem = {
  metricId: "11111111-1111-4111-8111-111111111111",
  name: BODY_WEIGHT,
  unit: "kg",
  category_name: "Wellness",
  category_color: "#E897A3",
  category_icon: "🔥",
  priority: 1,
  series: [
    { bucketStartISO: "2026-01-01T00:00:00.000Z", value: 70 },
    { bucketStartISO: "2026-01-02T00:00:00.000Z", value: 69.8 },
    { bucketStartISO: "2026-01-03T00:00:00.000Z", value: 69.5 },
  ],
  stats: {
    average: 69.8,
    min: 69.5,
    max: 70,
    count: 3,
  },
  requestedRange: REQUESTED_RANGE,
  actualRange: REQUESTED_RANGE,
  fallbackRangeUsed: false,
  fallbackStrategy: null,
  firstLogAt: "2026-01-01T01:00:00.000Z",
  lastLogAt: "2026-01-03T01:00:00.000Z",
  latestBucketStart: "2026-01-03T00:00:00.000Z",
  latestValue: 69.5,
  totalLogs: 3,
} satisfies DashboardVizItem;

// No logs in January: the backend charts December instead, 1 to 30 Dec in Asia/Jakarta, with
// the end exclusive (midnight starting 31 Dec).
const fallbackItem = {
  ...dashboardItem,
  metricId: "22222222-2222-4222-8222-222222222222",
  name: "Sleep",
  actualRange: {
    bucket: "1d" as const,
    startISO: "2025-11-30T17:00:00.000Z",
    endISO: "2025-12-30T17:00:00.000Z",
  },
  fallbackRangeUsed: true,
  fallbackStrategy: "last_activity_window" as const,
} satisfies DashboardVizItem;

const FALLBACK_NOTICE = /no logs in the selected range/i;
const BANNER_TEXT = /no logs in the selected range, so/i;

const respondWith = (items: DashboardVizItem[], fallbackMetrics: number, delayMs = 0) =>
  server.use(
    http.get(DASHBOARD_ENDPOINT, async () => {
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      return HttpResponse.json({
        status: "success",
        message: DASHBOARD_FETCHED_MESSAGE,
        data: {
          items,
          meta: { ...dashboardMeta, count: items.length, fallbackMetrics },
        },
      });
    }),
  );

/** How often the empty dashboard asked the metrics list for its total. */
let countRequests = 0;

const respondWithMetricCount = (totalCount: number, delayMs = 0) =>
  server.use(
    http.get(METRICS_ENDPOINT, async () => {
      countRequests += 1;
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
      return HttpResponse.json({
        status: "success",
        message: "Metrics fetched",
        data: { items: [], nextCursor: null, sort: "-createdAt", limit: 1, q: "", totalCount },
      });
    }),
  );

describe("DashboardContent integration", () => {
  beforeEach(() => {
    countRequests = 0;
    mockPush.mockReset();
    mockReplace.mockReset();
    mockSearchParams = new URLSearchParams();
  });

  it("shows loading skeleton then renders dashboard cards on success", async () => {
    server.use(
      http.get(DASHBOARD_ENDPOINT, async () => {
        await new Promise((resolve) => setTimeout(resolve, 120));
        return HttpResponse.json({
          status: "success",
          message: DASHBOARD_FETCHED_MESSAGE,
          data: {
            items: [dashboardItem],
            meta: dashboardMeta,
          },
        });
      }),
    );

    const { container } = renderWithProviders(<DashboardContent />);

    expect(container.querySelectorAll(PLACEHOLDER).length).toBeGreaterThan(0);
    expect(await screen.findByText(BODY_WEIGHT)).toBeInTheDocument();
    expect(screen.getByText(/n:\s*3/i)).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /metric chart for body weight/i }),
    ).toHaveAccessibleDescription(
      /average 69\.8 kg, minimum 69\.5 kg, maximum 70 kg, from 3 logs\.$/,
    );
  });

  // The dashboard's own payload counts only the metrics shown on it, so an empty one asks the
  // metrics list whether there are any at all (#330).
  describe("with no cards", () => {
    it("tells a user with no metrics to create the first one, and opens the form", async () => {
      const user = userEvent.setup();
      respondWith([], 0);
      respondWithMetricCount(0);

      renderWithProviders(<DashboardContent />);

      expect(await screen.findByRole("heading", { name: EMPTY_TITLE })).toBeInTheDocument();
      expect(screen.queryByText(HIDDEN_TEXT)).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: CREATE_FIRST }));
      expect(mockPush).toHaveBeenCalledWith("/metrics/new");
    });

    it("points to the settings when every metric is hidden from the dashboard", async () => {
      respondWith([], 0);
      respondWithMetricCount(3);

      renderWithProviders(<DashboardContent />);

      expect(await screen.findByRole("heading", { name: HIDDEN_TITLE })).toBeInTheDocument();
      expect(screen.getByText(HIDDEN_TEXT)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: CREATE_FIRST })).not.toBeInTheDocument();
    });

    it("keeps the loading placeholder until it knows which of the two to say", async () => {
      respondWith([], 0);
      respondWithMetricCount(0, 150);

      const { container } = renderWithProviders(<DashboardContent />);
      await waitFor(() => expect(countRequests).toBe(1));

      expect(container.querySelectorAll(PLACEHOLDER).length).toBeGreaterThan(0);
      expect(screen.queryByText(HIDDEN_TEXT)).not.toBeInTheDocument();
      expect(await screen.findByRole("heading", { name: EMPTY_TITLE })).toBeInTheDocument();
    });

    it("does not claim there are no metrics when it could not count them", async () => {
      const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

      try {
        respondWith([], 0);
        server.use(
          http.get(METRICS_ENDPOINT, () =>
            HttpResponse.json({ status: "fail", message: REFUSAL, data: null }, { status: 400 }),
          ),
        );

        renderWithProviders(<DashboardContent />);

        expect(await screen.findByRole("heading", { name: HIDDEN_TITLE })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: CREATE_FIRST })).not.toBeInTheDocument();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it("does not count the metrics when there are cards", async () => {
      respondWith([dashboardItem], 0);
      respondWithMetricCount(1);

      renderWithProviders(<DashboardContent />);

      expect(await screen.findByText(BODY_WEIGHT)).toBeInTheDocument();
      expect(countRequests).toBe(0);
    });

    it.each([
      ["no metrics", 0, EMPTY_TITLE],
      ["hidden metrics", 3, HIDDEN_TITLE],
    ])("has no critical accessibility violations with %s", async (_state, total, title) => {
      respondWith([], 0);
      respondWithMetricCount(total);

      const { container } = renderWithProviders(<DashboardContent />);
      await screen.findByRole("heading", { name: title });

      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe("when it cannot be loaded (#343)", () => {
    const TITLE = "Your dashboard couldn't be loaded";
    const TRY_AGAIN = { name: "Try again" };

    // The dashboard's query tries twice more before it gives up; here, without the seconds between.
    const impatientClient = () =>
      new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });

    const refuse = () =>
      server.use(
        http.get(DASHBOARD_ENDPOINT, () =>
          HttpResponse.json({ status: "fail", message: REFUSAL, data: null }, { status: 400 }),
        ),
      );

    let consoleErrorSpy: jest.SpyInstance;

    beforeEach(() => {
      consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    });

    afterEach(() => {
      consoleErrorSpy.mockRestore();
    });

    it("says so, and shows the cards once another try works", async () => {
      const user = userEvent.setup();
      refuse();

      const { container } = renderWithProviders(<DashboardContent />, {
        queryClient: impatientClient(),
      });

      const panel = await screen.findByRole("alert");
      expect(within(panel).getByRole("heading", { level: 2, name: TITLE })).toBeInTheDocument();
      // The server's own sentence, not Axios's "Request failed with status code 400".
      expect(panel).toHaveTextContent(REFUSAL);
      expect(await axe(container)).toHaveNoViolations();

      respondWith([dashboardItem], 0);
      await user.click(within(panel).getByRole("button", TRY_AGAIN));

      expect(await screen.findByText(BODY_WEIGHT)).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("shows that it is trying again when it had loaded before", async () => {
      const user = userEvent.setup();
      const queryClient = impatientClient();
      respondWith([dashboardItem], 0);
      const { container } = renderWithProviders(<DashboardContent />, { queryClient });
      await screen.findByText(BODY_WEIGHT);

      refuse();
      void queryClient.invalidateQueries();
      const tryAgain = await screen.findByRole("button", TRY_AGAIN);

      respondWith([dashboardItem], 0, 100);
      await user.click(tryAgain);

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(container.querySelectorAll(PLACEHOLDER).length).toBeGreaterThan(0);
      expect(await screen.findByText(BODY_WEIGHT)).toBeInTheDocument();
    });
  });

  describe("fallback range (#205)", () => {
    it("says nothing extra when no card falls back", async () => {
      respondWith([dashboardItem], 0);

      renderWithProviders(<DashboardContent />);

      expect(await screen.findByText(BODY_WEIGHT)).toBeInTheDocument();
      expect(screen.queryByText(FALLBACK_NOTICE)).not.toBeInTheDocument();
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    });

    it("tells a fallback card's dates, and only on that card", async () => {
      respondWith([dashboardItem, fallbackItem], 1);

      renderWithProviders(<DashboardContent />);

      const notice = await screen.findByText(
        "No logs in the selected range. Showing 1 Dec 2025 – 30 Dec 2025, the last period with logs.",
      );
      // The notice sits in the card's header, beside that card's title.
      expect(notice.closest("p")?.parentElement).toHaveTextContent("Sleep");
      expect(notice.closest("p")?.parentElement).not.toHaveTextContent(BODY_WEIGHT);
      expect(screen.getAllByText(FALLBACK_NOTICE)).toHaveLength(2); // the card, and the banner
    });

    it("shows one banner with the count, in the singular and the plural", async () => {
      respondWith([fallbackItem], 1);
      const { unmount } = renderWithProviders(<DashboardContent />);
      expect(
        await screen.findByText(
          "1 metric has no logs in the selected range, so its card shows the last period with logs.",
        ),
      ).toBeInTheDocument();
      unmount();

      respondWith(
        [fallbackItem, { ...fallbackItem, metricId: "33333333-3333-4333-8333-333333333333" }],
        2,
      );
      renderWithProviders(<DashboardContent />);
      await screen.findByText(BANNER_TEXT);
      expect(screen.getByRole("status")).toHaveTextContent(
        "2 metrics have no logs in the selected range, so their cards show the last period with logs.",
      );
    });

    it("hides the banner when dismissed, keeps the card's notice and moves focus to the cards", async () => {
      const user = userEvent.setup();
      respondWith([fallbackItem], 1);

      renderWithProviders(<DashboardContent />);

      await screen.findByText(BANNER_TEXT);
      await user.click(
        within(screen.getByRole("status")).getByRole("button", { name: "Dismiss notice" }),
      );

      expect(screen.queryByText(BANNER_TEXT)).not.toBeInTheDocument();
      expect(screen.getByText(FALLBACK_NOTICE)).toBeInTheDocument();
      expect(screen.getByRole("region", { name: "Dashboard metrics" })).toHaveFocus();
    });

    it("shows the banner again once the new range's data arrives, not before", async () => {
      const user = userEvent.setup();
      respondWith([fallbackItem], 1);

      const { rerender } = renderWithProviders(<DashboardContent />);
      await screen.findByText(BANNER_TEXT);
      await user.click(screen.getByRole("button", { name: "Dismiss notice" }));

      // A new range: the previous range's data stands in until the new response lands.
      respondWith([fallbackItem], 1, 150);
      mockSearchParams = new URLSearchParams("range=7d");
      rerender(<DashboardContent />);

      expect(screen.queryByText(BANNER_TEXT)).not.toBeInTheDocument();
      expect(await screen.findByText(BANNER_TEXT)).toBeInTheDocument();
    });

    it("has no accessibility violations with the banner and a fallback card", async () => {
      respondWith([dashboardItem, fallbackItem], 1);

      const { container } = renderWithProviders(<DashboardContent />);
      await screen.findByText(BANNER_TEXT);

      expect(await axe(container)).toHaveNoViolations();
    });
  });
});
