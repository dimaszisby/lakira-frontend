import { readFileSync } from "fs";
import path from "path";

// Reads the design tokens from disk and measures the contrast between two of them, for the token
// tests in src/styles/__tests__. Those run in the node environment and render nothing.

const TOKENS = path.join(process.cwd(), "src/styles/tokens");
const read = (file: string) => readFileSync(path.join(TOKENS, file), "utf8");

export type RGB = [number, number, number];

// Comments go first: "Equal to --text: h5/h6 ..." in `semantic.css` reads as a declaration.
const declarations = (css: string) =>
  new Map(
    [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(
      ([, name, value]) => [name, value],
    ),
  );

const themeBlock = (css: string, theme: "light" | "dark") => {
  const start = css.indexOf(`:root[data-theme="${theme}"] {`);
  if (start < 0) throw new Error(`no ${theme} block in semantic.css`);
  return css.slice(start, css.indexOf("}", start));
};

const hslToRgb = (body: string): RGB => {
  const [h, s, l] = body.trim().split(/\s+/).map(parseFloat);
  const sat = s / 100;
  const lig = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => lig - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255)) as RGB;
};

const palette = declarations(read("palette.css"));
const semantic = read("semantic.css");

/**
 * A semantic token's colour in one theme, followed through `var()` to the palette. For a token of a
 * component, pass its file, such as `components/chart.tokens.css`.
 */
export const resolveToken = (
  token: string,
  theme: "light" | "dark",
  componentFile?: string,
): RGB => {
  const scope = new Map([
    ...(componentFile ? declarations(read(componentFile)) : []),
    ...declarations(themeBlock(semantic, theme)),
  ]);
  let value = scope.get(token);
  if (!value) throw new Error(`${token} is not defined for the ${theme} theme`);
  for (let hops = 0; hops < 5; hops += 1) {
    const ref = /^var\((--[\w-]+)\)$/.exec(value.trim());
    if (!ref) break;
    value = scope.get(ref[1]) ?? palette.get(ref[1]) ?? "";
  }
  return hslToRgb(value);
};

const luminance = (rgb: RGB) => {
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The WCAG contrast ratio of two colours, 1 to 21. */
export const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
