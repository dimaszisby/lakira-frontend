import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import MetricCategoriesPageClient from "@/app/(app)/metric-categories/_components/MetricCategoriesPageClient";
import { DEFAULT_CATEGORY_LIST_PARAMS } from "@/features/metric-categories/listSearchParams";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

/**
 * The "Add Dummy" button shows only when NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS is
 * set, so this file turns the flag on. It is a file of its own so that
 * `MetricCategoriesPageClient.int.test.tsx` keeps rendering the page as it ships.
 */
jest.mock("@/lib/env", () => ({
  ...jest.requireActual<Record<string, unknown>>("@/lib/env"),
  isDummyActionsEnabled: true,
}));

// The address's search parameters, which the list reads its mode from.
let mockSearch = "";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn() }),
  usePathname: () => "/metric-categories",
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

const TIMESTAMP = "2026-02-18T08:00:00.000Z";

const DUMMY = {
  id: "44444444-4444-4444-8444-444444444444",
  name: "Dummy Wellness",
  color: "#E897A3",
  icon: "W",
  metricCount: 0,
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

/** A backend with no categories, until dummy ones are asked for. */
const mockBackend = () => {
  let items: Array<typeof DUMMY> = [];

  server.use(
    http.get("/api/proxy/metric-categories", () =>
      HttpResponse.json({
        status: "success",
        message: "Categories fetched",
        data: {
          items,
          nextCursor: null,
          sort: "-createdAt",
          limit: 50,
          q: "",
          totalCount: items.length,
        },
      }),
    ),
    http.post("/api/proxy/metric-categories/dummy", () => {
      items = [DUMMY];
      return HttpResponse.json(
        { status: "success", message: "Dummy categories generated", data: items },
        { status: 201 },
      );
    }),
  );
};

describe("MetricCategoriesPageClient with dummy actions on", () => {
  it.each(["pages", "scroll"] as const)(
    "shows the dummy categories without a reload, in %s mode",
    async (mode) => {
      const user = userEvent.setup();
      mockSearch = `mode=${mode}`;
      mockBackend();

      const { container } = renderWithProviders(
        <MetricCategoriesPageClient initialParams={{ ...DEFAULT_CATEGORY_LIST_PARAMS, mode }} />,
      );
      await screen.findByRole("heading", { name: "No categories yet" });

      await user.click(screen.getByRole("button", { name: "Add Dummy" }));

      expect((await screen.findAllByText(DUMMY.name)).length).toBeGreaterThan(0);
      expect(await screen.findByText("Add Dummy")).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    },
  );
});
