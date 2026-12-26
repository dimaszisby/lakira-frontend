import { act, fireEvent, render, screen } from "@testing-library/react";

import type { MetricFormInitial } from "@/features/metrics";
import MetricFormDialog from "@/features/metrics/components/MetricFormDialog";

const mockBack = jest.fn();
const mockRefresh = jest.fn();
const mockReplace = jest.fn();
const metricFormSpy = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    back: mockBack,
    refresh: mockRefresh,
    replace: mockReplace,
  }),
}));

jest.mock("@/features/metrics/components/MetricForm", () => ({
  __esModule: true,
  default: (props: {
    initialMetric: MetricFormInitial | null;
    onClose: () => void;
    onDeleted: (metricId: string) => void;
  }) => {
    metricFormSpy(props);
    return (
      <>
        <button type="button" onClick={props.onClose} aria-label="close metric form">
          Close
        </button>
        <button type="button" onClick={() => props.onDeleted("metric-1")}>
          Delete
        </button>
      </>
    );
  },
}));

describe("MetricFormDialog", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockBack.mockClear();
    mockRefresh.mockClear();
    mockReplace.mockClear();
    metricFormSpy.mockClear();
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it("passes initialMetric to MetricForm", () => {
    const initialMetric: MetricFormInitial = {
      id: "metric-1",
      name: "Sleep",
      defaultUnit: "hrs",
      description: null,
      isPublic: false,
      originalMetricId: null,
      category: undefined,
    };

    render(<MetricFormDialog initialMetric={initialMetric} />);

    const props = metricFormSpy.mock.calls[0]?.[0] as {
      initialMetric: MetricFormInitial | null;
      onClose: () => void;
    };

    expect(props.initialMetric).toEqual(initialMetric);
    expect(typeof props.onClose).toBe("function");
  });

  it("navigates back and refreshes on close", () => {
    render(<MetricFormDialog initialMetric={null} />);

    fireEvent.click(screen.getByRole("button", { name: /close metric form/i }));

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockRefresh).not.toHaveBeenCalled();

    act(() => {
      jest.runOnlyPendingTimers();
    });

    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  // It went back to the deleted metric's page, which said "Page not found" (#391).
  it.each([
    ["/metrics/metric-1", 1],
    ["/metrics/metric-1/logs", 1],
    ["/metric-categories/category-1", 0],
  ])("after a deletion over %s, goes to the metrics list %d times", (address, times) => {
    render(<MetricFormDialog initialMetric={null} />);

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    window.history.replaceState({}, "", address);
    fireEvent.popState(window);
    window.history.replaceState({}, "", "/");

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace.mock.calls).toEqual(times ? [["/metrics"]] : []);
    expect(mockRefresh).toHaveBeenCalledTimes(1 - times);
  });
});
