import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";

import MetricCategoryFormDialog from "@/app/(app)/metric-categories/_components/MetricCategoryFormDialog";
import MetricLogFormDialog from "@/features/metric-logs/components/MetricLogFormDialog";
import MetricSettingsFormDialog from "@/features/metric-settings/components/MetricSettingsFormDialog";
import MetricFormDialog from "@/features/metrics/components/MetricFormDialog";

const FORM = "form";

jest.mock("@/hooks/useDialogRoute", () => ({
  useDialogRoute: () => ({ close: jest.fn(), leaveDeleted: jest.fn(), isLeaving: true }),
}));

jest.mock("@/features/metrics/components/MetricForm", () => ({
  __esModule: true,
  default: () => <p>{FORM}</p>,
}));
jest.mock("@/features/metric-categories/components/MetricCategoryForm", () => ({
  __esModule: true,
  default: () => <p>{FORM}</p>,
}));
jest.mock("@/features/metric-logs/components/LogForm", () => ({
  __esModule: true,
  default: () => <p>{FORM}</p>,
}));
jest.mock("@/features/metric-settings/components/MetricSettingsForm", () => ({
  __esModule: true,
  default: () => <p>{FORM}</p>,
}));

// The page that takes a dialog's place has to be fetched. A form that stayed on the screen until
// then could be sent a second time (ADR-0082).
describe("A dialog that is being left for its page", () => {
  it.each<[string, ReactElement]>([
    ["metric", <MetricFormDialog key="metric" initialMetric={null} />],
    ["category", <MetricCategoryFormDialog key="category" initialCategory={null} />],
    ["log", <MetricLogFormDialog key="log" metricId="m1" unit="kg" />],
    ["settings", <MetricSettingsFormDialog key="s" metricId="m1" initialSettings={null} />],
  ])("shows that the page is loading instead of the %s form", (_name, dialog) => {
    render(dialog);

    expect(screen.getByRole("status", { name: "Loading content" })).toBeInTheDocument();
    expect(screen.queryByText(FORM)).not.toBeInTheDocument();
  });
});
