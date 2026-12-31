import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import type { ReactNode } from "react";

import Breadcrumbs from "@/app/(app)/metrics/[metricId]/_components/Breadcrumbs";
import { MetricDetailProvider } from "@/app/(app)/metrics/[metricId]/_components/MetricDetailContext";
import MetricDetailTabs from "@/app/(app)/metrics/[metricId]/_components/MetricDetailTabs";
import MetricHeaderSection from "@/app/(app)/metrics/[metricId]/_components/MetricHeaderSection";
import MetricSettingsSection from "@/app/(app)/metrics/[metricId]/_components/MetricSettingsSection";
import type { MetricSettingsExtendedVM } from "@/features/metric-settings/view-models";
import type { MetricHeaderVM } from "@/features/metrics/view-models";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

const mockPush = jest.fn();
let mockSegment: string | null = null;

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({
    href,
    children,
    ...props
  }: {
    href: string | { pathname?: string };
    children: ReactNode;
    [key: string]: unknown;
  }) => {
    const resolvedHref = typeof href === "string" ? href : (href?.pathname ?? "");
    return (
      <a href={resolvedHref} {...props}>
        {children}
      </a>
    );
  },
}));

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
  useSelectedLayoutSegment: () => mockSegment,
}));

const metricId = "metric-1";
const fixedTimestamp = "2026-02-01T00:00:00.000Z";
const METRIC_NAME = "Body Weight";

const header: MetricHeaderVM = {
  id: metricId,
  name: METRIC_NAME,
  defaultUnit: "kg",
  description: "Weekly tracking metric",
  isPublic: false,
  category: {
    id: "cat-1",
    name: "Wellness",
    color: "#E897A3",
    icon: "🔥",
    metricCount: 3,
    createdAt: fixedTimestamp,
    updatedAt: fixedTimestamp,
  },
  createdAt: fixedTimestamp,
  updatedAt: "2026-02-05T00:00:00.000Z",
};

const settings: MetricSettingsExtendedVM = {
  id: "settings-1",
  metricId,
  isActive: true,
  goalEnabled: true,
  goalType: "incremental",
  goalValue: 75,
  timeFrameEnabled: true,
  startDate: "2026-02-01T00:00:00.000Z",
  deadlineDate: "2026-03-01T00:00:00.000Z",
  alertEnabled: true,
  alertThresholds: 80,
  isAchieved: false,
  displayOptions: {
    showOnDashboard: true,
    priority: 1,
    chartType: "line",
    color: "#E897A3",
  },
  createdAt: fixedTimestamp,
  updatedAt: "2026-02-05T00:00:00.000Z",
};

/** `segment` is the page under the metric's layout, as the router gives it: `null` for Overview. */
function renderMetricDetailComposite(segment: string | null = null) {
  mockSegment = segment;

  return renderWithProviders(
    <MetricDetailProvider value={{ metricId, header, settings }}>
      <Breadcrumbs />
      <MetricHeaderSection />
      <MetricDetailTabs />
      <MetricSettingsSection />
    </MetricDetailProvider>,
  );
}

describe("Metric detail composite integration", () => {
  beforeEach(() => {
    mockPush.mockReset();
  });

  it("renders metric detail sections and marks the current tab active", async () => {
    renderMetricDetailComposite("logs");

    expect(screen.getByRole("link", { name: /metric library/i })).toHaveAttribute(
      "href",
      "/metrics",
    );
    expect(screen.getByRole("link", { name: /wellness/i })).toHaveAttribute(
      "href",
      "/metric-categories/cat-1",
    );

    expect(screen.getAllByText(METRIC_NAME).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Metric Settings")).toBeInTheDocument();
    expect(screen.getByText("Goal Settings")).toBeInTheDocument();
    expect(screen.getByText("Display Options")).toBeInTheDocument();

    const logsTab = screen.getByRole("link", { name: /^logs$/i });
    // The active tint moved into metric-tabs.recipe.css; the class names the
    // state, and the recipe owns the colour.
    expect(logsTab).toHaveClass("metric-tab-active");
    expect(logsTab).toHaveAttribute("href", `/metrics/${metricId}/logs`);
  });

  // That the router still gives the tab's segment under a dialog is checked in
  // `cypress/e2e/stack/metric-tabs-behind-a-dialog.cy.ts`.
  it.each([
    { shown: "the metric's own page", segment: null, tab: "Overview" },
    { shown: "its logs", segment: "logs", tab: "Logs" },
    { shown: "its settings", segment: "settings", tab: "Settings" },
    { shown: '"Edit Metric" with no page behind it', segment: "edit", tab: "Overview" },
  ])("marks only $tab when the page is $shown", ({ segment, tab }) => {
    renderMetricDetailComposite(segment);

    const nav = screen.getByRole("navigation", { name: "Metric tabs" });
    expect(within(nav).getByRole("link", { current: "page" })).toHaveTextContent(tab);
  });

  it("names the page by the metric, in its one h1", () => {
    renderMetricDetailComposite();

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: METRIC_NAME })).toBeInTheDocument();
  });

  it("routes to edit screens from metric header and settings actions", async () => {
    const user = userEvent.setup();

    renderMetricDetailComposite();

    await user.click(screen.getByRole("button", { name: /edit metric$/i }));
    expect(mockPush).toHaveBeenCalledWith(`/metrics/${metricId}/edit`);

    await user.click(screen.getByRole("button", { name: /edit metric settings/i }));
    expect(mockPush).toHaveBeenCalledWith(`/metrics/${metricId}/settings/edit`);
  });

  it("has no critical accessibility violations on metric detail composite", async () => {
    const { container } = renderMetricDetailComposite();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});
