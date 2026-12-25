import { act, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import DashboardLayout from "@/app/(app)/dashboard/layout";
import DashboardPage from "@/app/(app)/dashboard/page";
import type { DashboardVizResponse } from "@/features/data-visualizations/types";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders, TEST_ORGANIZATION_ID } from "@/src/test-utils/renderWithProviders";

// The notice used to ask for the profile from the browser, so it appeared above charts that were
// already on screen and pushed them down (#372). The page now loads both on the server.

// Only a server-side call says whose browser it is for, so this header tells the two apart. jsdom
// refuses to send the `Cookie` that `getServerAuthHeaders` returns beside it.
const mockAddress = "203.0.113.7";
const FORWARDED = "x-forwarded-for";
const mockOrganizationId = TEST_ORGANIZATION_ID;
const TITLE = "Confirm your email address";
const METRIC = "Body Weight";

jest.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      getAll: () => [],
      get: () => ({ value: `h.${btoa(JSON.stringify({ organizationId: mockOrganizationId }))}.s` }),
    }),
  headers: () => Promise.resolve(new Headers({ "x-forwarded-for": mockAddress })),
}));

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

const RANGE = {
  bucket: "1d" as const,
  startISO: "2026-01-01T00:00:00.000Z",
  endISO: "2026-01-31T00:00:00.000Z",
};
const DASHBOARD = {
  items: [
    {
      metricId: "11111111-1111-4111-8111-111111111111",
      name: METRIC,
      unit: "kg",
      category_name: "Wellness",
      category_color: "#E897A3",
      category_icon: "🔥",
      priority: 1,
      series: [{ bucketStartISO: RANGE.startISO, value: 70 }],
      stats: { average: 70, min: 70, max: 70, count: 1 },
      requestedRange: RANGE,
      actualRange: RANGE,
      fallbackRangeUsed: false,
      fallbackStrategy: null,
      firstLogAt: RANGE.startISO,
      lastLogAt: RANGE.startISO,
      latestBucketStart: RANGE.startISO,
      latestValue: 70,
      totalLogs: 1,
    },
  ],
  meta: {
    bucket: RANGE.bucket,
    tz: "Asia/Jakarta",
    range: { startISO: RANGE.startISO, endISO: RANGE.endISO },
    count: 1,
    fallbackMetrics: 0,
    totalMetrics: 1,
  },
  sync: { etagSeed: "seed" },
} satisfies DashboardVizResponse;

const UNVERIFIED = { id: "user-1", email: "ada@example.com", emailVerifiedAt: null };
const ok = (data: unknown) => HttpResponse.json({ status: "success", message: "OK", data });

/** Draws the page once, as the server does, and says who asked for the profile. */
const openDashboard = async (answer: (isServer: boolean) => Response) => {
  const askedBy: (string | null)[] = [];
  server.use(
    http.get("/api/proxy/analytics/dashboard", () => ok(DASHBOARD)),
    http.get("/api/proxy/auth/profile", ({ request }) => {
      const address = request.headers.get(FORWARDED);
      askedBy.push(address);
      return answer(address !== null);
    }),
  );

  const { container } = renderWithProviders(
    <DashboardLayout>{await DashboardPage({})}</DashboardLayout>,
  );
  return { askedBy, container };
};

/** Long enough for a request made on mounting to reach the server. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

describe("DashboardPage integration", () => {
  it("draws the reminder to confirm the email together with the charts", async () => {
    const { askedBy, container } = await openDashboard(() => ok(UNVERIFIED));

    // Synchronous on purpose: what comes later pushes the charts down.
    const reminder = screen.getByText(TITLE);
    const title = screen.getByRole("heading", { level: 1, name: "Dashboard" });
    const chart = screen.getByText(METRIC);
    expect(title.compareDocumentPosition(reminder)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(reminder.compareDocumentPosition(chart)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByRole("button", { name: "Dismiss notice" })).toBeInTheDocument();

    await settle();
    expect(askedBy).toEqual([mockAddress]);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("does not remind a user whose email is confirmed", async () => {
    const { askedBy } = await openDashboard(() =>
      ok({ ...UNVERIFIED, emailVerifiedAt: "2026-12-25T08:00:00.000Z" }),
    );

    expect(screen.getByText(METRIC)).toBeInTheDocument();
    await settle();
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(askedBy).toEqual([mockAddress]);
  });

  it("opens without the profile, and the browser asks for it again", async () => {
    const { askedBy } = await openDashboard((isServer) =>
      isServer
        ? HttpResponse.json({ status: "fail", message: "Forbidden" }, { status: 403 })
        : ok(UNVERIFIED),
    );

    expect(screen.getByText(METRIC)).toBeInTheDocument();
    expect(await screen.findByText(TITLE)).toBeInTheDocument();
    expect(askedBy).toEqual([mockAddress, null]);
  });
});
