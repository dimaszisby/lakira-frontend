---
paths:
  - src/styles/**
  - tailwind.config.mjs
  - "**/*.css"
  - "**/*.pcss"
  - src/components/**
  - src/features/**/components/**
---

# Styling and Design Tokens

Canonical references: [`docs/reference/style/color-palette.md`](../../docs/reference/style/color-palette.md), [`docs/reference/style/typography.md`](../../docs/reference/style/typography.md), [`docs/reference/components/component-styling-tailwind-and-tokens.md`](../../docs/reference/components/component-styling-tailwind-and-tokens.md). Decision record: [ADR-0016](../../docs/explanation/decisions/adr-0016-ui-primitives-conventions-ariakit-and-centralised-styling.md).

Tailwind 3 (not v4) with a six-layer CSS-variable token system.

## The layers

Import order in `src/styles/globals.css` is load-bearing. A token file imported out of order gets overridden by the layer that should have been beneath it.

```
palette → semantic → scales → typography → component tokens → component recipes
→ @tailwind base/components/utilities
```

1. **`tokens/palette.css`**: raw brand colours, with no UI meaning.
   - Stored as **bare HSL bodies** (`348 69% 86%`, no `hsl()` wrapper), so Tailwind can apply `<alpha-value>`.
   - The **only** file allowed to hold colour values.
2. **`tokens/semantic.css`**: UI meaning, theme-switched.
   - Surfaces: `--bg`, `--surface`, `--surface-2`, and `--tint-base`, the base a user colour is tinted over (ADR-0040).
   - Text: `--text`, `--text-emphasis` (equal to `--text`), `--text-secondary`, `--text-tertiary`, `--text-inverted`, `--text-error`, `--text-info`, `--text-placeholder`.
   - Borders and focus: `--border`, `--border-control`, `--ring`.
   - Interaction: `--input-bg`, `--overlay`, `--interactive-hover`, `--interactive-selected-bg`, `--interactive-selected-fg`, `--on-brand-fg`.
   - Status triads: `--status-error`, `-bg`, `-emphasis`, and the same for success, warning and info.
   - Defined for `:root, :root[data-theme="light"]` and overridden under `:root[data-theme="dark"]`. Status colours deliberately inherit.
3. **`tokens/scales.css`**:
   - space: `--space-1..7`;
   - radius: `--radius-xs..lg`, `--radius-full`;
   - elevation: `--shadow-xs..md`, `--elevation-control|popover|dialog`;
   - layering: `--z-*`;
   - the control scale: `--control-h|px|gap|radius-sm|md|lg`;
   - interaction: `--focus-ring-width`, `--focus-ring-offset`, `--disabled-opacity`, `--overlay-opacity`, `--selected-tint-alpha`, `--selected-border-alpha`;
   - motion: `--duration-fast|normal`, `--ease-standard`;
   - icons and targets: `--icon-xs..lg`, `--target-min`, `--target-icon-button`;
   - Button aliases of the control scale.
4. **`tokens/typography.css`**: font smoothing, base element defaults, and the semantic text classes (`.text-body1`, `.text-caption`, `.text-button`, `.text-link`, …).
5. **`tokens/components/<x>.tokens.css`**: a component's mapping onto semantic and scale tokens, in `@layer base`.
6. **`tokens/components/<x>.recipe.css`**: the `.x` class and its `[data-variant]` / `[data-size]` / `[data-state]` selectors, in `@layer components`.

## Styling contract

| Decision | Lives only in | Never in a component as |
| --- | --- | --- |
| Raw colour values | `palette.css` | hex, `rgb()`, `bg-white`, `ring-black/5` |
| Colour meaning | `semantic.css` | a palette variable or palette name |
| Size, radius, elevation, z-index, focus, disabled, motion, icon size | `scales.css`, `<x>.tokens.css` | an arbitrary value such as `z-[60]` or `w-[22rem]` |
| Variant, size and state styling, including tint strength | `<x>.recipe.css` | a class map, or a tint such as `bg-brand-primary/15` |
| Runtime values (user-picked colour, slider position) | TSX `style` as a **custom property** only, read by a recipe | `style={{ backgroundColor }}` |
| Layout (flex, grid, gap, position, truncate, sr-only) | TSX utilities | n/a |

A one-off semantic utility such as `text-ink-secondary` on a caption is still fine in TSX: it resolves to a central token.

## Hard rules

These are mechanically enforced:

- **Only token colours exist.** `tailwind.config.mjs` defines `theme.colors` in place of Tailwind's palette, so `bg-white` or `text-gray-400` generates no CSS at all.
- **No raw colours in CSS outside `palette.css`.** Stylelint enforces `color-no-hex`, `color-named: "never"` and `function-disallowed-list: ["rgb", "rgba"]`; `scales.css` may use `rgb()` for shadow colours.
- **Everywhere a component is written** — `src/components/ui`, `src/components/layout`, `src/features`, `src/app` — ESLint rejects:
  - colour utilities with an opacity modifier;
  - inline `style` keys that are not CSS custom properties.

  These two protect the token system's actual jurisdiction, colour. An ad-hoc tint produces a colour that exists in no token, so nothing can check its contrast and dark mode cannot override it independently; a non-custom-property inline style puts styling in the markup where no recipe can reach it. Widened from `ui/` on 2026-09-15.

- **In `src/components/ui/**` only,** ESLint additionally rejects arbitrary values (`tailwindcss/no-arbitrary-value`, which also checks strings passed to `cn()`). This stays scoped to the primitives deliberately: a primitive has no business reaching for an escape hatch, but a page may legitimately need `min-h-[50vh]`, `grid-rows-[auto_1fr_auto]` or `[scrollbar-width:none]` — viewport units, grid templates and raw CSS properties the token system does not model. Those are not token bypasses; there is no token they could have used.

  An exception needs a disable comment with a reason, like SwipeableCard's framer-motion `x`.

- **Dynamic values reach CSS as custom properties.** When a value is genuinely data — a user's category colour, a computed chart height — pass it as a custom property and let a recipe read it: `style={categoryColorStyle(color)}` with `.category-color-bg`, or `chartHeightStyle(px)` with `.chart-box`. Mind the units: React appends `px` to a bare number for `style={{ height }}`, but a custom property is an opaque string and needs `${n}px` written out.

- **A user colour is tinted in its recipe, opaque, over `--tint-base`.** `.category-color-bg` mixes 20 % of the colour into it with `color-mix`, and the text is the theme's ink, so it meets 4.5:1 for any colour in both themes. A translucent overlay depends on the surface beneath, and failed at 4.11:1 in the dark metrics table ([ADR-0040](../../docs/explanation/decisions/adr-0040-a-category-chip-is-an-opaque-tint-on-a-fixed-base.md)); `src/styles/__tests__/category-chip-contrast.test.ts` checks the guarantee from the tokens.

These are enforced by review:

- **Never reference a palette variable from a component.** Components consume layer 2 or layer 5. If no semantic token expresses what you need, add one to `semantic.css`, defined for both themes.
- **Never write an arbitrary font size.** Use the named scale: `text-h3`, `text-body1`, `text-caption`. In recipe CSS, read it with `theme("fontSize.caption")` rather than repeating the value.
- **New values must match the current look.** Add a token that reproduces an existing value instead of silently restyling. The brand identity is fixed input: palette values, brand mapping, Button colour tokens, fonts and type scale.
- **A `p` or a heading sets its own colour and size** on a box whose colour does not follow the
  theme, such as `bg-status-info-bg`, which stays light in both. `typography.css` styles the element
  itself, so it inherits neither from the box: two notices were light on light in the dark theme
  (#331, #348). jsdom cannot see it, so show the box to axe in the stack suite, in both themes.
- **Theme switching** is `data-theme` on `<html>` (`darkMode: ["class", '[data-theme="dark"]']`, driven by `next-themes`, whose inline script applies it before paint). A bare `.dark` class does nothing.
- **A list picks its table or its cards in CSS, at `sm`.** Render both, with `hidden sm:block` on the table and `sm:hidden` on the cards and their sort chips; never choose the variant in JavaScript. `lg` is the shell's breakpoint, not a list's ([ADR-0035](../../docs/explanation/decisions/adr-0035-a-list-picks-table-or-cards-in-css-at-sm.md)). The same goes for what wraps a list: a different wrapper per width makes React build the list again, which closes an open card and takes the cursor out of the search field (#434).
- **A styling sweep ships with the rule that stops it recurring.** Replacing strays one by one is
  a snapshot that drifts back; pair it with the theme restriction or lint rule above that makes the
  next stray fail (2026-09-11).
- **Merge classes with `cn()`** from `src/lib/cn.ts`. Never concatenate class strings. `cn` knows the named type scale, so `cn("text-caption", "text-ink-secondary")` keeps both classes.

## Adding a component's styles

Follow the two-file pattern:

```
src/styles/tokens/components/badge.tokens.css   → @layer base, component → semantic/scale tokens
src/styles/tokens/components/badge.recipe.css   → @layer components, .badge + [data-variant]
```

1. **Register both** in `globals.css`, after the existing component files and before `@tailwind`.
2. **Drive variants and state with attributes:** `data-variant`, `data-size`, `data-state`, or Ariakit's `data-active-item` / `data-focus-visible` / `aria-*`. Not conditional class strings.
3. **Use the fallback-chain pattern** from `button.recipe.css`:

```css
.badge { background: hsl(var(--badge-bg, var(--surface)) / 100%); }
.badge[data-variant="danger"] { --badge-bg: var(--badge-danger-bg); }
```

4. **Reuse the shared recipes before writing a new one:**
   - `.input-shell` (fields and picker triggers);
   - `.popover` / `.listbox` / `.listbox-item`;
   - `.spinner` and `.skeleton`;
   - `.color-swatch`.
5. **Order state rules by ascending specificity,** or Stylelint's `no-descending-specificity` fails: base, then `:focus-visible` / `:disabled`, then `:hover:not(...)`.

## Known token-system defects

- **Button colour tokens fail two WCAG criteria, in both themes** — accepted and recorded in [ADR-0017](../../docs/explanation/decisions/adr-0017-accept-the-button-contrast-deviations.md), which carries the full measured tables.
  - **1.4.3 Contrast (Minimum):** every light-mode variant fails, worst at secondary hover (1.61:1); in dark mode destructive (3.16:1) and two hover states fail. `--button-destructive-fg` is never overridden for dark, which is why it is not a light-mode-only problem.
  - **1.4.11 Non-text Contrast:** every button boundary fails against every light-mode surface (1.64–3.00:1). Most acute on secondary, whose border is its only affordance.
  - Repointing to the next ramp step does **not** fix it — the 700 steps reach only 3.12:1 and 4.39:1 under white text. Changing them is a brand decision, not a refactor. `jest-axe` cannot catch this: colour contrast is not evaluated in jsdom. The Cypress axe check does measure it, and excludes `.button` from `color-contrast` for this reason (`cypress/support/a11y.ts`); without that exclusion 7 of the 16 public-page checks fail, measured 2026-09-29.
- `palette.css` carries two "Current vs Figma" drift comments (`matchagreen-100`, `goldenyellow-100`). The CSS is authoritative until someone reconciles them.
- `src/styles/output.css` is generated by `build:css` and is not part of the normal build. Do not import it.

## Fonts

`display` = Quicksand, `ui` = Plus Jakarta Sans, both loaded via `next/font/local` in `src/app/fonts.ts` with `display: "swap"`, from files committed under `src/app/_fonts/` ([ADR-0051](../../docs/explanation/decisions/adr-0051-fonts-are-built-from-committed-files.md)). `next/font/google` is banned by lint: it downloads the font during `next build`. Do not add a font without a performance justification; see `.claude/rules/performance.md`.

## CSS lint

`npm run lint:css` runs Stylelint over `src/**/*.{css,pcss}` as a separate CI gate. `format-on-edit.sh` runs `stylelint --fix` after every CSS edit.
