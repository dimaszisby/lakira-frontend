import { act, screen } from "@testing-library/react";

import { MetricDetailProvider } from "@/app/(app)/metrics/[metricId]/_components/MetricDetailContext";
import MetricLogDialog from "@/app/(app)/metrics/[metricId]/logs/_components/MetricLogDialog";
import type { MetricLogVM } from "@/features/metric-logs/view-models";
import type { MetricHeaderVM } from "@/features/metrics/view-models";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

const metricId = "11111111-1111-4111-8111-111111111111";
const timestamp = "2026-02-20T08:00:00.000Z";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ back: jest.fn(), refresh: jest.fn() }),
}));

const header: MetricHeaderVM = {
  id: metricId,
  name: "Body Weight",
  defaultUnit: "kg",
  description: "Weekly body-weight logs",
  isPublic: false,
  category: null,
  createdAt: timestamp,
  updatedAt: timestamp,
};

const log: MetricLogVM = {
  id: "log-1",
  metricId,
  logValue: 72.5,
  loggedAt: timestamp,
  type: "manual",
  createdAt: timestamp,
  updatedAt: timestamp,
};

const renderDialog = async (initialLog?: MetricLogVM) => {
  renderWithProviders(
    <MetricDetailProvider value={{ metricId, header, settings: null }}>
      <MetricLogDialog initialLog={initialLog} />
    </MetricDetailProvider>,
  );
  // The dialog finishes opening after the first render.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

describe("MetricLogDialog", () => {
  it("opens an empty form in the unit of the metric's page", async () => {
    await renderDialog();

    expect(screen.getByRole("dialog", { name: "Add Log Entry" })).toBeInTheDocument();
    expect(screen.getByLabelText("Log Value (kg)")).toHaveValue(null);
  });

  it("opens an existing log with its value, in the same unit", async () => {
    await renderDialog(log);

    expect(screen.getByRole("dialog", { name: "Edit Log Entry" })).toBeInTheDocument();
    expect(screen.getByLabelText("Log Value (kg)")).toHaveValue(72.5);
  });
});
