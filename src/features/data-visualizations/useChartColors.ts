import { useMemo, useSyncExternalStore } from "react";

// src/styles/tokens/components/chart.tokens.css
const CHART_TOKENS = {
  line: "--chart-line",
  goal: "--chart-goal",
  axis: "--chart-axis",
  grid: "--chart-grid",
} as const;

type ChartColorName = keyof typeof CHART_TOKENS;

/** A colour is undefined when its token is missing; Chart.js then uses its own default. */
export type ChartColors = Record<ChartColorName, string | undefined>;

const NAMES = Object.keys(CHART_TOKENS) as ChartColorName[];
const SEPARATOR = "|";

// The theme is `data-theme` on <html>, set by next-themes. Watching the attribute rather than
// `useTheme()` reads the tokens after the new theme applies: `useTheme()` re-renders its readers
// before the provider's effect has written the attribute.
const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
};

// One string, so React can compare two snapshots by value.
const getSnapshot = () => {
  const styles = getComputedStyle(document.documentElement);
  return NAMES.map((name) => styles.getPropertyValue(CHART_TOKENS[name]).trim()).join(SEPARATOR);
};

const getServerSnapshot = () => "";

/**
 * The chart's colours in the current theme, as strings a canvas accepts. Canvas drawing cannot
 * read CSS variables, so the chart cannot follow the theme through CSS as other components do.
 */
export function useChartColors(): ChartColors {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return useMemo(() => {
    const values = snapshot.split(SEPARATOR);
    return Object.fromEntries(
      NAMES.map((name, i) => [name, values[i] ? `hsl(${values[i]})` : undefined]),
    ) as ChartColors;
  }, [snapshot]);
}
