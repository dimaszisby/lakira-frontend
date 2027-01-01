import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import { MetricDetailProvider } from "@/app/(app)/metrics/[metricId]/_components/MetricDetailContext";
import MetricLogsClient from "@/app/(app)/metrics/[metricId]/logs/_components/MetricLogsClient";
import { DEFAULT_METRIC_LOG_LIST_PARAMS } from "@/features/metric-logs/listSearchParams";
import type { MetricHeaderVM } from "@/features/metrics/view-models";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

/**
 * The "Generate Dummy" button shows only when NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS is set, so this file
 * turns the flag on. It is a file of its own so that `MetricLogsClient.int.test.tsx` keeps rendering
 * the page as it ships.
 */
jest.mock("@/lib/env", () => ({
  ...jest.requireActual<Record<string, unknown>>("@/lib/env"),
  isDummyActionsEnabled: true,
}));

const METRIC_ID = "metric-1";
const TIMESTAMP = "2026-02-20T08:00:00.000Z";
const NEVER = Infinity;
// Longer than the ten seconds the page waits. The clock is faked, so none of it is really waited.
const PAST_THE_WAIT = { timeout: 20_000 };

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/metrics/metric-1/logs",
  useSearchParams: () => new URLSearchParams(),
}));

const header: MetricHeaderVM = {
  id: METRIC_ID,
  name: "Body Weight",
  defaultUnit: "kg",
  description: "Weekly body-weight logs",
  isPublic: false,
  category: null,
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

const LOG = {
  id: "log-1",
  metricId: METRIC_ID,
  logValue: 73.25,
  type: "manual",
  loggedAt: TIMESTAMP,
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

/**
 * A metric without logs, whose backend writes them some time after it has accepted the request: they
 * are there from the count numbered `readyAtCheck` after its answer, or with the answer itself when
 * that is 0.
 */
const mockBackend = ({ readyAtCheck = 0, failingCheck = NEVER } = {}) => {
  let checks = 0;
  let isAccepted = false;

  server.use(
    http.get("/api/proxy/metric-logs", ({ request }) => {
      // The page's own list asks for 50.
      const isCount = new URL(request.url).searchParams.get("limit") === "1";
      if (isCount && isAccepted) checks += 1;
      if (isCount && isAccepted && checks === failingCheck) {
        return HttpResponse.json({ status: "error", message: "Busy", data: null }, { status: 400 });
      }
      const items = isAccepted && checks >= readyAtCheck ? [LOG] : [];
      return HttpResponse.json({
        status: "success",
        message: "ok",
        data: {
          items,
          nextCursor: null,
          sort: "-loggedAt",
          limit: 50,
          q: "",
          totalCount: items.length,
        },
      });
    }),
    http.post(`/api/proxy/metric-logs/${METRIC_ID}/dummy`, () => {
      isAccepted = true;
      return HttpResponse.json(
        { status: "success", message: "Accepted", data: { jobId: "job-1" } },
        { status: 202 },
      );
    }),
  );
};

const renderPage = async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  const view = renderWithProviders(
    <MetricDetailProvider value={{ metricId: METRIC_ID, header, settings: null }}>
      <MetricLogsClient initialParams={DEFAULT_METRIC_LOG_LIST_PARAMS} />
    </MetricDetailProvider>,
  );
  await screen.findByRole("heading", { name: "No logs yet" });
  return { user, ...view };
};

const findButton = () => screen.findByRole("button", { name: "Generate Dummy" }, PAST_THE_WAIT);

describe("MetricLogsClient with dummy actions on", () => {
  beforeEach(() => {
    // Only the timers that the waiting uses: MSW answers in real time.
    jest.useFakeTimers({
      doNotFake: [
        "Date",
        "setImmediate",
        "clearImmediate",
        "nextTick",
        "queueMicrotask",
        "performance",
        "hrtime",
        "requestAnimationFrame",
        "cancelAnimationFrame",
      ],
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([
    ["when they are there with the answer", { readyAtCheck: 0 }],
    ["when they come after the answer", { readyAtCheck: 3 }],
    ["when one count fails on the way", { readyAtCheck: 3, failingCheck: 2 }],
  ])("shows the new logs without a reload, %s", async (_, backend) => {
    mockBackend(backend);
    const { user } = await renderPage();

    await user.click(await findButton());

    expect((await screen.findAllByText(/73\.25/, {}, PAST_THE_WAIT)).length).toBeGreaterThan(0);
    expect(await findButton()).toBeInTheDocument();
    expect(screen.queryByText(/aren't there yet/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says so when the logs do not come, and can be pressed again", async () => {
    mockBackend({ readyAtCheck: NEVER });
    const { user, container } = await renderPage();

    await user.click(await findButton());
    expect(await screen.findByRole("button", { name: "Saving..." })).toBeInTheDocument();

    expect(await screen.findByText(/aren't there yet/, {}, PAST_THE_WAIT)).toBeInTheDocument();
    expect(await findButton()).not.toHaveAttribute("aria-disabled");
    jest.useRealTimers();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows a refusal on the page, until the next try", async () => {
    mockBackend();
    server.use(
      http.post(
        `/api/proxy/metric-logs/${METRIC_ID}/dummy`,
        () =>
          HttpResponse.json(
            { status: "fail", message: "Dummy data is disabled on this server", data: null },
            { status: 400 },
          ),
        { once: true },
      ),
    );
    const { user, container } = await renderPage();

    await user.click(await findButton());

    expect(await screen.findByRole("alert")).toHaveTextContent(/dummy data is disabled/i);
    jest.useRealTimers();
    expect(await axe(container)).toHaveNoViolations();

    await userEvent.click(await findButton());
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect((await screen.findAllByText(/73\.25/)).length).toBeGreaterThan(0);
  });
});
