---
paths:
  - src/components/**
  - src/features/**/components/**
  - src/app/**
  - "**/*.int.test.tsx"
---

# Accessibility

Canonical baseline: [`docs/reference/accessibility-baseline.md`](../../docs/reference/accessibility-baseline.md). Release gate: [`docs/how-to/releases/a11y-release-checklist.md`](../../docs/how-to/releases/a11y-release-checklist.md).

Target is **WCAG 2.1 AA**, with 2.2 criteria where practical.

## Build on Ariakit

`@ariakit/react` is the accessible-primitive foundation — Modal, Select, DateTimePicker, SegmentedControl, and so on. **Reach for it before hand-rolling any interactive widget.** Focus management, ARIA wiring, and keyboard interaction are the hard parts, and a hand-rolled dropdown gets them wrong in ways that unit tests do not catch.

If Ariakit has no primitive for what you need, the widget needs a documented keyboard model before it needs styling.

What is built on it today: Modal (`Dialog`), Select, DateTimePicker (`Popover` plus a `role="grid"` `Composite`), ColorField (`Popover`), SegmentedControl and ListModeToggle (`RadioGroup`), CategorySelect (`Combobox`). Slider stays hand-rolled on the WAI-ARIA slider pattern. See [ADR-0016](../../docs/explanation/decisions/adr-0016-ui-primitives-conventions-ariakit-and-centralised-styling.md).

- **Render Ariakit radios as native inputs.** Ariakit only selects a radio on arrow-key focus when it is a real `<input type="radio">`. Rendered as a `<button>`, arrow keys move focus without changing the value. Wrap the input in a `<label>` and style the label.
- **An error outside a page goes through `showError`** (`src/lib/show-error.ts`), never `toast.error`. It is an alert, stays until it is closed, and `Modal` keeps it from being `inert`, so a screen reader gets it over an open dialog too ([ADR-0087](../../docs/explanation/decisions/adr-0087-a-refusal-is-told-wherever-the-user-is.md)).
- **A list box holds only options.** An action in it, such as "Try again" or "Create", is a `ComboboxItem`: the arrow keys miss a plain `<button>`, and axe refuses it. Any text goes outside the list, with a role or without: "Loading…" and "No categories found" too, since a list box with text and no option fails axe. See `CategorySelect` (#382, #429).

## Structure

- **Exactly one `<main>` per route** under `src/app/`.
- Landmarks for the shell: `<header>`, `<nav>`, `<main>`, `<footer>`. `src/components/layout/` owns these.
- Heading hierarchy descends without skipping. A page has one `<h1>`. `cypress/e2e/public/auth-pages.a11y.cy.ts` and `cypress/e2e/stack/app-pages.a11y.cy.ts` check it on every page they visit (kit `page-headings`).
- A route that is only a dialog, opened directly, titles the dialog with the page's `h1` (`Modal`'s `titleAs="h1"`); its intercept, over a page that has one, keeps the default `h2` ([ADR-0032](../../docs/explanation/decisions/adr-0032-a-dialog-that-is-the-page-titles-it-with-an-h1.md)).
- Below `lg` the bottom bar is the only navigation and the account page is where a user signs out; there is no drawer ([ADR-0033](../../docs/explanation/decisions/adr-0033-sign-out-lives-on-the-account-page-below-lg.md)). A control some widths do not need is removed at those widths with `hidden` / `lg:*`, never moved off screen, which leaves it in the tab order.
- Links navigate; buttons act. A `<div onClick>` is neither — it is invisible to keyboard and screen reader users.

## Every interactive element

- Reachable and operable by keyboard, in a sensible tab order.
- Has a visible focus indicator: a `--focus-ring-width` outline in `--ring` with `--focus-ring-offset`. For Ariakit composite items, style `[data-focus-visible]` too. Do not remove outlines without replacing them.
- Has an accessible name: visible text, `aria-label` or `aria-labelledby`. When there is visible text, the accessible name must contain it (WCAG 2.5.3); do not override a visible label with a different `aria-label`.
- **A clickable table row is named by its caller.** `Table` requires `rowLabel` wherever `onRowClick` is passed, worded as the mobile card is ("Open metric …"), so no two rows share a name ([ADR-0037](../../docs/explanation/decisions/adr-0037-a-clickable-row-is-named-by-its-caller.md)). axe does not flag duplicate names; a table's unit suite checks that two rows' names differ.
- Has a pointer target of at least 24×24 CSS px (WCAG 2.2 AA; `--target-min`). Icon buttons inside fields use `--target-icon-button`. A smaller visual, such as a slider thumb, gets its hit area from a pseudo-element.
- Uses `disabled` or `aria-disabled` for its disabled state, and has a style for it.
- **Is never `disabled` while it may hold the focus**, such as a button that was just pressed, or a form's fields while it saves. The browser takes the focus off it, and a keyboard user is back at the start of the page. Use `Button`'s `loading`, or `aria-disabled` with a handler that does nothing, and dim it by its colours: `opacity` fades the focus ring too. If the button goes away instead, say where the focus goes next. jsdom keeps the focus on a disabled button, so check this in Cypress ([ADR-0078](../../docs/explanation/decisions/adr-0078-a-button-that-may-hold-the-focus-is-not-disabled.md), and [ADR-0081](../../docs/explanation/decisions/adr-0081-a-form-keeps-the-focus-while-it-saves.md) for forms).
- Never depends on dragging alone (WCAG 2.5.7). A swipe or drag action needs a single-pointer and keyboard alternative, like SwipeableCard's "More actions" button.
- Respects `prefers-reduced-motion`. Recipes turn transitions off under it, and framer-motion animations use `useReducedMotion`.

## Content

- Every `<img>` has `alt`. Decorative images get `alt=""`. Lint enforces this, along with the rest of the recommended `jsx-a11y` set — all as **errors**, so they fail CI rather than adding to a warning backlog.
- Form inputs have associated `<label>`s. A placeholder is not a label.
- A value drawn over an empty input is told in text as well: an `sr-only` `role="status"` that the input names in `aria-describedby`. See `CategorySelect` (#440).
- Error messages are associated with their field via `aria-describedby` and announced, not only coloured red.
- Colour is never the sole carrier of meaning. Status needs an icon or text alongside the token colour.
- Contrast meets AA against the **semantic** tokens in both themes. Check dark mode explicitly — `semantic.css` overrides surfaces and text independently, so a pairing that passes in light can fail in dark.

## Testing

**Every `*.int.test.tsx` asserts no axe violations:**

```tsx
const { container } = renderWithProviders(<MetricsPageClient />);
expect(await axe(container)).toHaveNoViolations();
```

`toHaveNoViolations` is registered globally in `jest.setup.ts`, so it is available in unit tests too — use it on any component that owns interactive structure, not just at the page level.

jsdom has no layout and no `inert`, so `jest.setup.ts` shims `Element.checkVisibility` (Ariakit uses it to find tabbable elements) and `HTMLElement.inert`. Two consequences for tests:

- Ariakit dialogs portal into `document.body`. Query them with `screen` and run axe on `document.body`.
- jsdom does not apply `inert` to keyboard navigation, so Tab cannot be shown to wrap inside a modal. Assert that the rest of the page is `inert`, which is the mechanism browsers enforce.

Queries in tests should be by role and accessible name. `getByRole("button", { name: /save/i })` failing is usually a real accessibility defect, not a test that needs a `data-testid`.

## Current tooling gaps

Know these so you do not mistake a passing lint run for a passing a11y check:

- **`eslint-plugin-jsx-a11y` is fully enabled as of 2026-09-23** — the recommended set, as errors,
  listed explicitly in `eslint.config.mjs` so adding a rule is a visible decision. It found no
  defects when switched on; its value is catching the next one. Two deliberate exceptions carry
  disable comments with reasons (`SwipeableCard`'s Escape handler, `CategorySelect`'s `autoFocus`
  passthrough).
- **`jsx-a11y/no-redundant-roles` is off, deliberately.** Its common case is `role="list"` on a
  `<ul>`, which is not redundant here: Tailwind's preflight sets `list-style: none` on every `ul`,
  and Safari + VoiceOver then drop list semantics — item count and boundaries stop being announced.
  The three mobile lists restate the role for that reason. **Do not remove those roles**, and do not
  re-enable the rule without a plan for them.
- **Real-browser checks exist since 2026-09-29**, contrast included: `cypress-axe` over every
  public page in both themes, in CI as its own step (`npm run test:e2e:a11y`), and over the
  signed-in pages with `npm run test:e2e:stack`, locally and in the nightly `frontend-stack-e2e`
  workflow, not on pull requests (kit `stack-suites-in-ci`). The stack suite checks those pages
  both empty (`app-pages.a11y.cy.ts`) and with a card and a row on them
  (`app-pages-with-data.a11y.cy.ts`, since 2026-10-17); the second found an unnamed chart canvas
  that every empty-state run had missed. See `.claude/rules/testing.md` § E2E. Two exclusions
  from `color-contrast`, both in `cypress/support/a11y.ts`: ADR-0017's buttons, and the header
  wordmark as a logotype. The
  signed-in pages are therefore checked every night, and before merge only when someone runs the
  stack suite; the gate table in `.claude/rules/workflow.md` says when that is.

Automated coverage is now lint, `jest-axe` and Cypress with `cypress-axe`, and none is sufficient
alone. Lint reads the source and catches structural mistakes — a handler on a `<div>`, an invalid
ARIA prop — before the component runs. `jest-axe` reads the rendered tree and catches roughly a
third of real issues, but nothing in jsdom evaluates colour contrast (which is why ADR-0017's
deviations pass every Jest suite). The Cypress layer is the one that measures contrast, in a real
browser; it still sees only what axe can detect, and only on the pages it visits. **Keyboard-test anything you build by hand**, and read `.claude/rules/styling.md` §
Known token-system defects before trusting a contrast claim.
