import { onlineManager } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";
import type { ReactElement } from "react";
import type * as React from "react";

import MetricCategoriesPageClient from "@/app/(app)/metric-categories/_components/MetricCategoriesPageClient";
import MetricListSection from "@/app/(app)/metric-categories/[categoryId]/_components/MetricListSection";
import MetricsPageClient from "@/app/(app)/metrics/_components/MetricsPageClient";
import { MetricDetailProvider } from "@/app/(app)/metrics/[metricId]/_components/MetricDetailContext";
import MetricLogsClient from "@/app/(app)/metrics/[metricId]/logs/_components/MetricLogsClient";
import { DEFAULT_CATEGORY_LIST_PARAMS } from "@/features/metric-categories/listSearchParams";
import { DEFAULT_METRIC_LOG_LIST_PARAMS } from "@/features/metric-logs/listSearchParams";
import { DEFAULT_METRIC_LIST_PARAMS } from "@/features/metrics/listSearchParams";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

// The four lists fail in the same ways and must say the same things, so they share one suite
// (#343). Each used to call itself empty whenever it had no rows, whatever the reason.

// The page number is in the URL, and the logs list follows it, so the URL has to move here too.
let mockSearch = "";
const mockListeners = new Set<() => void>();
const mockNavigate = (href: string) => {
  mockSearch = href.split("?")[1] ?? "";
  mockListeners.forEach((listener) => listener());
};

jest.mock("next/navigation", () => {
  const { useMemo, useSyncExternalStore } = jest.requireActual<typeof React>("react");
  const router = {
    push: jest.fn(),
    replace: (href: string) => mockNavigate(href),
    prefetch: jest.fn(),
  };
  const subscribe = (listener: () => void) => {
    mockListeners.add(listener);
    return () => mockListeners.delete(listener);
  };
  return {
    useRouter: () => router,
    usePathname: () => "/list",
    useParams: () => ({ categoryId: "cat-1" }),
    useSearchParams: () => {
      const search = useSyncExternalStore(subscribe, () => mockSearch);
      return useMemo(() => new URLSearchParams(search), [search]);
    },
  };
});

const AT = "2026-12-20T08:00:00.000Z";
const METRICS = "/api/proxy/metrics";
const REFUSAL = "This list is out of reach";
const TRY_AGAIN = "Try again";
const LOAD_MORE = /^load more/i;
const LOADING = /loading content/i;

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

type Mode = "pages" | "scroll";
type ListCase = {
  list: string;
  endpoint: string;
  render: (params: { mode: Mode; q?: string }) => ReactElement;
  /** The one row of page 1, the one of page 2, and the text each shows. */
  rows: [object, object];
  texts: [string, string];
  title: string;
  /** What a list says when it is empty, or when a search found nothing. */
  untrue: RegExp;
};

const metricRows: Pick<ListCase, "endpoint" | "rows" | "texts"> = {
  endpoint: METRICS,
  rows: [metric("m-1", "Weight"), metric("m-2", "Sleep")],
  texts: ["Weight", "Sleep"],
};

const LISTS: ListCase[] = [
  {
    ...metricRows,
    list: "metrics",
    render: (params) => (
      <MetricsPageClient initialParams={{ ...DEFAULT_METRIC_LIST_PARAMS, ...params }} />
    ),
    title: "Your metrics couldn't be loaded",
    untrue: /no metrics (yet|found)/i,
  },
  {
    ...metricRows,
    list: "a category's metrics",
    render: (params) => (
      <MetricListSection initialParams={{ ...DEFAULT_METRIC_LIST_PARAMS, ...params }} />
    ),
    title: "This category's metrics couldn't be loaded",
    untrue: /no metrics (in this category|found)/i,
  },
  {
    list: "categories",
    endpoint: "/api/proxy/metric-categories",
    render: (params) => (
      <MetricCategoriesPageClient initialParams={{ ...DEFAULT_CATEGORY_LIST_PARAMS, ...params }} />
    ),
    rows: [category("c-1", "Health"), category("c-2", "Fitness")],
    texts: ["Health", "Fitness"],
    title: "Your categories couldn't be loaded",
    untrue: /no categories (yet|found)/i,
  },
  {
    list: "logs",
    endpoint: "/api/proxy/metric-logs",
    render: ({ q = "" }) => (
      <MetricDetailProvider
        value={{
          metricId: "metric-1",
          header: { ...metric("metric-1", "Weight"), description: "" },
          settings: null,
        }}
      >
        <MetricLogsClient initialParams={{ ...DEFAULT_METRIC_LOG_LIST_PARAMS, q }} />
      </MetricDetailProvider>
    ),
    rows: [log("l-1", 74), log("l-2", 81)],
    texts: ["74", "81"],
    title: "This metric's logs couldn't be loaded",
    untrue: /no logs (yet|found)/i,
  },
];

/**
 * A backend with two pages of one row each, where the test decides which requests fail. They fail
 * with a 400, since a 5xx is retried for seconds first; `load-errors.cy.ts` covers a 503.
 */
const backend = ({ endpoint, rows }: ListCase) => {
  const state: { fails: "all" | "page 2" | "none" } = { fails: "none" };
  server.use(
    http.get(endpoint, ({ request }) => {
      const isSecondPage = new URL(request.url).searchParams.get("after") === "cursor-2";
      if (state.fails === "all" || (state.fails === "page 2" && isSecondPage)) {
        return HttpResponse.json({ status: "fail", message: REFUSAL }, { status: 400 });
      }
      return HttpResponse.json({
        status: "success",
        message: "ok",
        data: {
          items: [rows[isSecondPage ? 1 : 0]],
          nextCursor: isSecondPage ? null : "cursor-2",
          sort: "-createdAt",
          limit: 1,
          q: "",
          totalCount: 150,
        },
      });
    }),
  );
  return state;
};

const expectRow = (text: string) =>
  waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));

const errorPanel = async (title: string) => {
  const heading = await screen.findByRole("heading", { name: title });
  return within(heading.closest('[role="alert"]') as HTMLElement);
};

describe("A list that cannot be loaded", () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    mockSearch = "";
    // Outside production, each failed call is logged on purpose.
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    act(() => onlineManager.setOnline(true));
  });

  describe.each(LISTS)("$list", (listCase) => {
    const { render, title, untrue, texts } = listCase;
    const modes: Mode[] = listCase.list === "logs" ? ["pages"] : ["pages", "scroll"];

    it.each(modes)("says so, and never that it is empty, in %s mode", async (mode) => {
      backend(listCase).fails = "all";

      const { container } = renderWithProviders(render({ mode }));

      const panel = await errorPanel(title);
      expect(panel.getByText(REFUSAL)).toBeInTheDocument();
      expect(screen.queryByText(untrue)).not.toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it.each(modes)("does not say that a search found nothing, in %s mode", async (mode) => {
      backend(listCase).fails = "all";

      renderWithProviders(render({ mode, q: "7" }));

      await errorPanel(title);
      expect(screen.queryByText(untrue)).not.toBeInTheDocument();
    });

    it.each(modes)("shows its rows once another try works, in %s mode", async (mode) => {
      const user = userEvent.setup();
      const requests = backend(listCase);
      requests.fails = "all";
      renderWithProviders(render({ mode }));
      const panel = await errorPanel(title);

      requests.fails = "none";
      await user.click(panel.getByRole("button", { name: TRY_AGAIN }));

      await expectRow(texts[0]);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it.each(modes)("keeps loading while there is no connection, in %s mode", async (mode) => {
      backend(listCase);
      onlineManager.setOnline(false);

      renderWithProviders(render({ mode }));

      expect(screen.getByRole("status", { name: LOADING })).toBeInTheDocument();
      expect(screen.queryByText(untrue)).not.toBeInTheDocument();

      act(() => onlineManager.setOnline(true));
      await expectRow(texts[0]);
    });

    it("keeps a way back when a later page fails", async () => {
      const user = userEvent.setup();
      backend(listCase).fails = "page 2";
      renderWithProviders(render({ mode: "pages" }));
      await expectRow(texts[0]);

      const nextButton = screen.getByRole("button", { name: "Next page" });
      await user.click(nextButton);
      await errorPanel(title);
      // The same pager, not a new one, so a keyboard user's place in the page is kept.
      expect(nextButton).toBeInTheDocument();
      // Where page 3 starts is not known until page 2 has loaded.
      expect(nextButton).toBeDisabled();
      expect(screen.queryByText(untrue)).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Previous page" }));
      await expectRow(texts[0]);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe.each(LISTS.filter(({ list }) => list !== "logs"))("$list, loading more", (listCase) => {
    it("keeps the rows, says that more could not be loaded, and can try again", async () => {
      const user = userEvent.setup();
      const requests = backend(listCase);
      requests.fails = "page 2";
      renderWithProviders(listCase.render({ mode: "scroll" }));
      await expectRow(listCase.texts[0]);

      await user.click(screen.getByRole("button", { name: LOAD_MORE }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load more. Try again.");
      await expectRow(listCase.texts[0]);

      requests.fails = "none";
      await user.click(screen.getByRole("button", { name: LOAD_MORE }));
      await expectRow(listCase.texts[1]);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
