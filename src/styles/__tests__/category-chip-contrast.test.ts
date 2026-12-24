/**
 * @jest-environment node
 *
 * Reads the token files from disk; nothing is rendered.
 */

import type { RGB } from "@/src/test-utils/token-contrast";
import { contrast, resolveToken } from "@/src/test-utils/token-contrast";

/**
 * A category chip's text meets WCAG 1.4.3's 4.5:1 for every colour a user can pick.
 *
 * `.category-color-bg` mixes 20 % of the user's colour into `--tint-base`, and the chip's text is
 * the theme's `--text` (ADR-0040). The colour is user data, so no single pairing can be checked;
 * this computes the worst case over a grid of colours from the tokens themselves, so a later
 * change to `--tint-base` or `--text` that breaks the guarantee fails here. The translucent tint
 * it replaced measured 4.12:1 in the dark metrics table (register row F-56).
 */

// The share of the user's colour in `category-color.recipe.css`.
const TINT = 0.2;
const MIN_RATIO = 4.5;

const mix = (color: RGB, base: RGB): RGB =>
  color.map((c, i) => TINT * c + (1 - TINT) * base[i]) as RGB;

// 18 steps per channel, 0 to 255: 5,832 colours, the extremes included.
const STEPS = Array.from({ length: 18 }, (_, i) => i * 15);
const GRID: RGB[] = STEPS.flatMap((r) => STEPS.flatMap((g) => STEPS.map((b) => [r, g, b] as RGB)));

describe("category chip contrast", () => {
  it.each(["light", "dark"] as const)(
    "keeps the chip's text at 4.5:1 or more for every colour in the %s theme",
    (theme) => {
      const base = resolveToken("--tint-base", theme);
      const ink = resolveToken("--text", theme);

      const worst = Math.min(...GRID.map((color) => contrast(ink, mix(color, base))));

      expect(worst).toBeGreaterThanOrEqual(MIN_RATIO);
    },
  );
});
