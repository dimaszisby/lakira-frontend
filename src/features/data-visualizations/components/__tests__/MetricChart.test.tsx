import { act, cleanup, render, screen } from "@testing-library/react";

import MetricChart from "@/features/data-visualizations/components/MetricChart";
import type { VizResponse } from "@/features/data-visualizations/types";

const lineSpy = jest.fn();
const BUCKET_1 = "2026-02-01T00:00:00.000Z";
const BUCKET_2 = "2026-02-02T00:00:00.000Z";
const ROOT_CLASS = "chart-root";
const EMPTY_CLASS = "chart-empty";
const METRIC_NAME = "Body Weight";

jest.mock("react-chartjs-2", () => ({
  __esModule: true,
  Line: (props: unknown) => {
    lineSpy(props);
    return <div data-testid="metric-chart-line" />;
  },
}));

const baseData: VizResponse = {
  series: [
    { bucketStartISO: BUCKET_1, value: 12 },
    { bucketStartISO: BUCKET_2, value: 20 },
  ],
  stats: {
    average: 16,
    min: 12,
    max: 20,
    count: 2,
  },
  meta: {
    metricId: "metric-1",
    unit: "kg",
    bucket: "1d",
    tz: "Asia/Jakarta",
    range: {
      startISO: "2026-02-01T00:00:00.000Z",
      endISO: "2026-02-03T00:00:00.000Z",
    },
  },
};

describe("MetricChart", () => {
  beforeEach(() => {
    lineSpy.mockClear();
  });

  it("renders empty state when all datapoints are missing", () => {
    render(
      <MetricChart
        metricName={METRIC_NAME}
        className={EMPTY_CLASS}
        data={{
          ...baseData,
          series: [
            { bucketStartISO: BUCKET_1, value: null },
            { bucketStartISO: BUCKET_2, value: null },
          ],
        }}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("No data");
    expect(screen.getByRole("status")).toHaveClass(EMPTY_CLASS);
    expect(screen.queryByTestId("metric-chart-line")).not.toBeInTheDocument();
    expect(screen.queryByText(/from \d+ logs?\./)).not.toBeInTheDocument();
  });

  it("describes the chart with a summary of its values", () => {
    render(<MetricChart metricName={METRIC_NAME} data={baseData} goalValue={18} />);

    expect(
      screen.getByRole("img", { name: /metric chart for body weight/i }),
    ).toHaveAccessibleDescription(
      /average 16 kg, minimum 12 kg, maximum 20 kg, from 2 logs\. Goal 18 kg\.$/,
    );
  });

  it("renders chart with metric dataset and expected options", () => {
    render(<MetricChart metricName={METRIC_NAME} data={baseData} className={ROOT_CLASS} />);

    expect(screen.getByRole("img", { name: /metric chart for body weight/i })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /metric chart for body weight/i })).toHaveClass(
      ROOT_CLASS,
    );
    expect(screen.getByTestId("metric-chart-line")).toBeInTheDocument();

    const props = lineSpy.mock.calls[0]?.[0] as {
      data: { datasets: Array<{ label: string; data: Array<{ x: string; y: number }> }> };
      options: {
        plugins: { legend: { display: boolean } };
        scales: { x: { time: { unit: string } } };
      };
    };

    expect(props.data.datasets).toHaveLength(1);
    expect(props.data.datasets[0]?.label).toBe("kg");
    expect(props.options.plugins.legend.display).toBe(false);
    expect(props.options.scales.x.time.unit).toBe("day");
  });

  // A line needs two neighbouring values, so without dots a value logged on its own was not drawn
  // at all: eleven weigh-ins, one every other day, gave an empty chart (#327).
  it("draws a dot for each value, so one with no neighbour is visible", () => {
    render(
      <MetricChart
        metricName={METRIC_NAME}
        data={{
          ...baseData,
          series: [
            { bucketStartISO: BUCKET_1, value: 12 },
            { bucketStartISO: BUCKET_2, value: null },
          ],
        }}
      />,
    );

    const props = lineSpy.mock.calls[0]?.[0] as {
      data: { datasets: Array<{ pointRadius: number }> };
    };

    expect(props.data.datasets[0]?.pointRadius).toBeGreaterThan(0);
  });

  describe("colours", () => {
    const root = document.documentElement;
    const setTokens = (line: string, axis: string) => {
      root.style.setProperty("--chart-line", line);
      root.style.setProperty("--chart-axis", axis);
    };
    const lastColours = () => {
      const props = lineSpy.mock.calls.at(-1)?.[0] as {
        data: { datasets: Array<{ borderColor?: string; pointBackgroundColor?: string }> };
        options: { scales: Record<"x" | "y", { ticks: { color?: string } }> };
      };
      const [metric] = props.data.datasets;
      return {
        line: metric?.borderColor,
        dot: metric?.pointBackgroundColor,
        x: props.options.scales.x.ticks.color,
        y: props.options.scales.y.ticks.color,
      };
    };

    afterEach(() => {
      cleanup(); // before the attributes go, or the mounted chart reacts to that as a theme change
      root.removeAttribute("style");
      root.removeAttribute("data-theme");
    });

    it("come from the tokens and follow a theme change while the chart is open", async () => {
      setTokens("194 28% 48%", "0 0% 36%");
      render(<MetricChart metricName={METRIC_NAME} data={baseData} />);

      expect(lastColours()).toEqual({
        line: "hsl(194 28% 48%)",
        dot: "hsl(194 28% 48%)",
        x: "hsl(0 0% 36%)",
        y: "hsl(0 0% 36%)",
      });

      // next-themes switches the theme by setting this attribute on <html>.
      await act(async () => {
        setTokens("196 36% 79%", "0 0% 85%");
        root.setAttribute("data-theme", "dark");
        await Promise.resolve();
      });

      expect(lastColours()).toEqual({
        line: "hsl(196 36% 79%)",
        dot: "hsl(196 36% 79%)",
        x: "hsl(0 0% 85%)",
        y: "hsl(0 0% 85%)",
      });
    });

    it("are left to the chart library when the tokens are missing", () => {
      render(<MetricChart metricName={METRIC_NAME} data={baseData} />);

      expect(lastColours()).toEqual({
        line: undefined,
        dot: undefined,
        x: undefined,
        y: undefined,
      });
    });
  });

  it("names the metric in the label instead of its id", () => {
    render(<MetricChart data={baseData} metricName={METRIC_NAME} />);

    expect(screen.getByRole("img")).toHaveAccessibleName(`Metric chart for ${METRIC_NAME}`);
    expect(screen.getByRole("img")).not.toHaveAccessibleName(/metric-1/);
  });

  it("hides the canvas, which react-chartjs-2 gives role img, behind the labelled wrapper", () => {
    render(<MetricChart metricName={METRIC_NAME} data={baseData} />);

    expect(lineSpy.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ "aria-hidden": true }));
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });

  it("adds goal dataset and enables legend when goal value is finite", () => {
    render(<MetricChart metricName={METRIC_NAME} data={baseData} goalValue={18} />);

    const props = lineSpy.mock.calls[0]?.[0] as {
      data: { datasets: Array<{ label: string; data: Array<{ x: string; y: number }> }> };
      options: { plugins: { legend: { display: boolean } } };
    };

    expect(props.data.datasets).toHaveLength(2);
    expect(props.data.datasets[1]?.label).toBe("Goal");
    expect(props.data.datasets[1]?.data).toEqual([
      { x: BUCKET_1, y: 18 },
      { x: BUCKET_2, y: 18 },
    ]);
    expect(props.options.plugins.legend.display).toBe(true);
  });

  it("does not add goal dataset when goal value is not finite", () => {
    render(<MetricChart metricName={METRIC_NAME} data={baseData} goalValue={Number.NaN} />);

    const props = lineSpy.mock.calls[0]?.[0] as {
      data: { datasets: unknown[] };
      options: { plugins: { legend: { display: boolean } } };
    };

    expect(props.data.datasets).toHaveLength(1);
    expect(props.options.plugins.legend.display).toBe(false);
  });

  it("formats tooltip label with unit and handles missing values", () => {
    render(<MetricChart metricName={METRIC_NAME} data={baseData} />);

    const props = lineSpy.mock.calls[0]?.[0] as {
      options: {
        plugins: {
          tooltip: {
            callbacks: {
              label: (ctx: { raw: { y: number } | number | null }) => string;
            };
          };
        };
      };
    };

    const label = props.options.plugins.tooltip.callbacks.label;
    expect(label({ raw: { y: 10 } })).toBe("10 kg");
    expect(label({ raw: { y: "11" } as unknown as { y: number } })).toBe("11 kg");
    expect(label({ raw: "12" as unknown as number })).toBe("12 kg");
    // A week's or a month's value is an average, with every decimal the division gave it (#332).
    expect(label({ raw: { y: 73.80714285714285 } })).toBe("73.81 kg");
    expect(label({ raw: null })).toBe("No data");
    expect(label({ raw: Number.NaN })).toBe("No data");
  });

  it("falls back to default dataset label and trims unitless tooltip output", () => {
    render(
      <MetricChart
        metricName={METRIC_NAME}
        data={{ ...baseData, meta: { ...baseData.meta, unit: "   " } }}
      />,
    );

    const props = lineSpy.mock.calls[0]?.[0] as {
      data: { datasets: Array<{ label: string }> };
      options: {
        plugins: {
          tooltip: {
            callbacks: {
              label: (ctx: { raw: { y: number } | number | null }) => string;
            };
          };
        };
      };
    };

    expect(props.data.datasets[0]?.label).toBe("Value");

    const label = props.options.plugins.tooltip.callbacks.label;
    expect(label({ raw: { y: 8 } })).toBe("8");
  });

  it("sanitizes non-finite datapoints to NaN in dataset", () => {
    render(
      <MetricChart
        metricName={METRIC_NAME}
        data={{
          ...baseData,
          series: [
            { bucketStartISO: BUCKET_1, value: 12 },
            { bucketStartISO: BUCKET_2, value: Number.POSITIVE_INFINITY },
          ],
        }}
      />,
    );

    const props = lineSpy.mock.calls[0]?.[0] as {
      data: { datasets: Array<{ data: Array<{ x: string; y: number }> }> };
    };

    expect(props.data.datasets[0]?.data).toEqual([
      { x: BUCKET_1, y: 12 },
      { x: BUCKET_2, y: Number.NaN },
    ]);
  });

  it("leaves out a point whose label does not parse when the rest are valid", () => {
    render(
      <MetricChart
        metricName={METRIC_NAME}
        data={{
          ...baseData,
          series: [
            { bucketStartISO: BUCKET_1, value: 12 },
            { bucketStartISO: "not a date", value: 14 },
          ],
        }}
      />,
    );

    const props = lineSpy.mock.calls[0]?.[0] as {
      data: { datasets: Array<{ data: Array<{ x: string; y: number }> }> };
    };

    expect(props.data.datasets[0]?.data).toEqual([{ x: BUCKET_1, y: 12 }]);
  });

  it("falls back safely when unit is not a string at runtime", () => {
    render(
      <MetricChart
        metricName={METRIC_NAME}
        data={{
          ...baseData,
          meta: {
            ...baseData.meta,
            unit: null as unknown as string,
          },
        }}
      />,
    );

    const props = lineSpy.mock.calls[0]?.[0] as {
      data: { datasets: Array<{ label: string }> };
      options: {
        plugins: {
          tooltip: {
            callbacks: {
              label: (ctx: { raw: { y: number } | number | null }) => string;
            };
          };
        };
      };
    };

    expect(props.data.datasets[0]?.label).toBe("Value");
    expect(props.options.plugins.tooltip.callbacks.label({ raw: { y: 5 } })).toBe("5");
  });

  it("falls back to unknown metric when the name is blank", () => {
    render(<MetricChart data={baseData} metricName="   " />);

    expect(
      screen.getByRole("img", { name: /metric chart for unknown metric/i }),
    ).toBeInTheDocument();
  });
});
