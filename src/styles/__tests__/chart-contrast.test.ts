/**
 * @jest-environment node
 *
 * Reads the token files from disk; nothing is rendered.
 */

import { contrast, resolveToken } from "@/src/test-utils/token-contrast";

/**
 * A chart is a canvas, so the browser accessibility checks cannot measure what it draws. Without
 * these tokens Chart.js used its own colours, and in the dark theme its axis labels were nearly
 * unreadable (#327). Every chart sits on a card, whose background is `--surface`.
 */

const FILE = "components/chart.tokens.css";

describe.each(["light", "dark"] as const)("chart contrast in the %s theme", (theme) => {
  const surface = resolveToken("--surface", theme);

  it.each([
    ["--chart-line", 3, "1.4.11, graphics"],
    ["--chart-goal", 3, "1.4.11, graphics"],
    ["--chart-axis", 4.5, "1.4.3, text"],
  ])("keeps %s at %s:1 or more (WCAG %s)", (token, minimum) => {
    expect(contrast(resolveToken(token, theme, FILE), surface)).toBeGreaterThanOrEqual(minimum);
  });
});
