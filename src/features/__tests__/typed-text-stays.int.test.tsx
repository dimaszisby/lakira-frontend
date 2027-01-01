import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import MetricCategoryFormDialog from "@/app/(app)/metric-categories/_components/MetricCategoryFormDialog";
import MetricLogFormDialog from "@/features/metric-logs/components/MetricLogFormDialog";
import MetricSettingsFormDialog from "@/features/metric-settings/components/MetricSettingsFormDialog";
import type { MetricSettingsExtendedVM } from "@/features/metric-settings/view-models";
import MetricFormDialog from "@/features/metrics/components/MetricFormDialog";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), refresh: jest.fn() };

jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => new URLSearchParams(),
}));

/**
 * The page under an edit dialog can be asked for again while the user types, and the form is then
 * given its record anew. Until 2027-01-01 it started over, and the text was gone (#421, ADR-0092).
 * `cypress/e2e/stack/typed-text-stays.cy.ts` checks the same with the real router.
 */

const METRIC_ID = "11111111-1111-4111-8111-111111111111";
const SETTINGS_ID = "22222222-2222-4222-8222-222222222222";
const TIMESTAMP = "2026-02-18T08:00:00.000Z";
const LATER = "2026-02-19T08:00:00.000Z";
const TIMES = { createdAt: TIMESTAMP, updatedAt: TIMESTAMP };
const DESCRIPTION = "Description";

const METRIC = {
  id: METRIC_ID,
  name: "Pulse",
  defaultUnit: "bpm",
  description: "",
  isPublic: false,
  originalMetricId: null,
};
const CATEGORY = {
  id: "category-1",
  name: "Health",
  color: "#E897A3",
  icon: "x",
  metricCount: 0,
  ...TIMES,
};
const LOG = {
  id: "log-1",
  metricId: METRIC_ID,
  logValue: 6,
  loggedAt: TIMESTAMP,
  type: "manual" as const,
  ...TIMES,
};
const DISPLAY = {
  showOnDashboard: false,
  priority: 1,
  chartType: "line",
  color: "#E897A3",
} as const;
const SETTINGS: MetricSettingsExtendedVM = {
  id: SETTINGS_ID,
  metricId: METRIC_ID,
  isActive: true,
  goalEnabled: false,
  goalType: null,
  goalValue: null,
  timeFrameEnabled: false,
  startDate: null,
  deadlineDate: null,
  alertEnabled: false,
  alertThresholds: 0,
  isAchieved: false,
  displayOptions: DISPLAY,
  ...TIMES,
};

/** Each dialog with its record as it was, and as it comes while the user types. */
const METRIC_DIALOG = {
  dialog: "metric",
  before: <MetricFormDialog initialMetric={METRIC} />,
  after: <MetricFormDialog initialMetric={{ ...METRIC, name: "Renamed" }} />,
};
const SETTINGS_DIALOG = {
  dialog: "settings",
  before: <MetricSettingsFormDialog metricId={METRIC_ID} initialSettings={SETTINGS} />,
  after: (
    <MetricSettingsFormDialog
      metricId={METRIC_ID}
      initialSettings={{ ...SETTINGS, displayOptions: { ...DISPLAY, priority: 4 } }}
    />
  ),
};

type User = ReturnType<typeof userEvent.setup>;
const typeIn = (label: string | RegExp, text: string) => async (user: User) => {
  const field = screen.getByLabelText(label);
  await user.clear(field);
  await user.type(field, text);
};

const CASES = [
  {
    ...METRIC_DIALOG,
    change: typeIn(DESCRIPTION, "At rest"),
    sent: { name: "Renamed", description: "At rest", defaultUnit: "bpm" },
  },
  {
    dialog: "category",
    before: <MetricCategoryFormDialog initialCategory={CATEGORY} />,
    after: <MetricCategoryFormDialog initialCategory={{ ...CATEGORY, color: "#112233" }} />,
    change: typeIn("Category Name", "Sport"),
    sent: { name: "Sport", color: "#112233", icon: "x" },
  },
  {
    dialog: "log",
    before: <MetricLogFormDialog metricId={METRIC_ID} unit="bpm" initialLog={LOG} />,
    after: (
      <MetricLogFormDialog
        metricId={METRIC_ID}
        unit="bpm"
        initialLog={{ ...LOG, logValue: 7, loggedAt: LATER }}
      />
    ),
    change: typeIn(/^log value/i, "8"),
    sent: { logValue: 8, loggedAt: LATER },
  },
  {
    ...SETTINGS_DIALOG,
    change: async (user: User) => {
      await user.click(screen.getByRole("switch", { name: "Show on Dashboard" }));
    },
    sent: {
      metricId: METRIC_ID,
      goalEnabled: false,
      displayOptions: { ...DISPLAY, showOnDashboard: true, priority: 4 },
    },
  },
  {
    ...SETTINGS_DIALOG,
    dialog: "settings, with a goal just turned on,",
    change: async (user: User) => {
      await user.click(screen.getByRole("switch", { name: "Goal Enabled" }));
      await typeIn("Goal Value", "60")(user);
    },
    // The form fills in the type itself.
    sent: {
      goalEnabled: true,
      goalType: "incremental",
      goalValue: 60,
      displayOptions: { ...DISPLAY, priority: 4 },
    },
  },
];

describe("An edit dialog whose record comes again while the user types", () => {
  const saved = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    const none = () =>
      HttpResponse.json({ status: "success", message: "ok", data: { items: [], limit: 15 } });
    server.use(
      http.get("/api/proxy/metrics", none),
      http.get("/api/proxy/metric-categories", none),
      http.put("*/api/*", async ({ request }) => {
        saved(await request.json());
        return HttpResponse.json({ status: "success", message: "ok", data: { id: "changed" } });
      }),
    );
  });

  it.each(CASES)(
    "saves what was typed in the $dialog form, and the new values of the rest",
    async ({ before, after, change, sent }) => {
      const user = userEvent.setup();
      const { rerender } = renderWithProviders(before);
      await change(user);

      rerender(after);
      expect(await axe(document.body)).toHaveNoViolations();

      const save = screen.getByRole("button", { name: /^save/i });
      await waitFor(() => expect(save).toBeEnabled());
      await user.click(save);
      await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
      expect(saved).toHaveBeenCalledWith(expect.objectContaining(sent));
    },
  );

  // The field keeps this text itself: it is not a value of the form until a category is chosen.
  it("keeps text in the Category field that is not a chosen category", async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithProviders(METRIC_DIALOG.before);
    await user.type(screen.getByRole("combobox", { name: "Category" }), "Spo");

    rerender(METRIC_DIALOG.after);
    expect(screen.getByRole("combobox", { name: "Category" })).toHaveValue("Spo");
    expect(screen.getByLabelText("Metric Name")).toHaveValue("Renamed");
  });
});
