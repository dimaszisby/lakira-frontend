/**
 * @jest-environment node
 *
 * Reads source from disk; nothing is rendered.
 */

import { globSync, readFileSync } from "fs";
import path from "path";

/**
 * No component may use one of Tailwind's `animate-*` utilities: they keep moving when the device
 * asks for reduced motion (docs/reference/accessibility-baseline.md § 8). The dashboard's and the
 * metric page's placeholders pulsed that way until #332.
 *
 * A placeholder takes the `.skeleton` class and a spinner `.spinner`, which both answer to
 * `prefers-reduced-motion` in `src/styles/tokens/components/feedback.recipe.css`. A one-off
 * animation can be written `motion-safe:animate-*`.
 */
const ANIMATE_UTILITY = /(?<!motion-safe:)\banimate-(?:[a-z]|\[)[\w-]*/g;

const ROOT = process.cwd();
const files = globSync("src/**/*.tsx", { cwd: ROOT });

describe("animation utilities", () => {
  it("reads the components, and tells the two forms apart", () => {
    // Without this, a glob or a pattern that matched nothing would leave no offenders.
    expect(files.length).toBeGreaterThan(50);
    expect("h-12 animate-pulse rounded-md".match(ANIMATE_UTILITY)).toEqual(["animate-pulse"]);
    expect("h-12 motion-safe:animate-pulse".match(ANIMATE_UTILITY)).toBeNull();
  });

  it("are not used where reduced motion cannot stop them", () => {
    const offenders = files
      .filter((file) => !file.includes("__tests__"))
      .flatMap((file) =>
        [...readFileSync(path.join(ROOT, file), "utf8").matchAll(ANIMATE_UTILITY)].map(
          (match) => `${file}: ${match[0]}`,
        ),
      );

    expect(offenders).toEqual([]);
  });
});
