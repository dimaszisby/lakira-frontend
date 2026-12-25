---
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "**/*.spec.ts"
  - "**/*.spec.tsx"
  - "**/*.int.test.ts"
  - "**/*.int.test.tsx"
  - jest.config.ts
  - jest.unit.config.ts
  - jest.integration.config.ts
  - jest.setup.ts
  - jest.global-setup.ts
  - jest.integration.setup.ts
  - cypress/**
  - src/test-utils/**
---

# Testing

Full strategy: [`docs/explanation/testing-strategy.md`](../../docs/explanation/testing-strategy.md).

Stack: **Jest 29** (two configs) + React Testing Library + MSW 2 + `jest-axe` + Cypress 15. There is no Vitest and no Playwright — do not introduce either without a decision doc.

## The filename decides the suite

| Filename | Config | Runs under |
|---|---|---|
| `*.int.test.ts(x)` | `jest.integration.config.ts` | `npm run test:integration` **only** |
| `*.test.ts(x)`, `*.spec.ts(x)` | `jest.unit.config.ts` | `npm run test:unit` **only** |

`jest.unit.config.ts` explicitly excludes `*.int.test.*`. **Never put both kinds in one file** — one of them will silently never run.

Both configs extend `jest.config.ts`, which owns the alias mapper (kept in sync with `tsconfig.json`), `identity-obj-proxy` for CSS, and the `transformIgnorePatterns` allowance for `msw`.

## Unit tests

Colocate in `__tests__/` beside the source. Render through `renderWithProviders` from `src/test-utils/renderWithProviders.tsx` — it supplies the Jotai `Provider` and a `QueryClientProvider` with retries disabled, and accepts `route` and `initialQueryData`.

```tsx
renderWithProviders(<MetricCard metric={metric} />, { route: "/metrics" });
```

Query by accessible role and name, not by test id or class. Prefer `userEvent` over `fireEvent`.

**To test under Strict Mode, pass `reactStrictMode: true`**, which wraps the whole tree, providers
included, as `next.config.ts` does. A `<StrictMode>` nested inside `renderWithProviders` doubles
renders but **not** effects, so it cannot reproduce anything that depends on the extra
effect-and-subscription cycle `next dev` runs. Measured 2026-09-29; see ADR-0021. The double
render alone can still catch a bug (it caught the Modal remount, measured 2026-09-30), so a
nested wrapper is incomplete, not inert. Use the option regardless.

```tsx
renderWithProviders(<VerifyEmailPanel token={token} />, { reactStrictMode: true });
```

`jest.setup.ts` gives you `@testing-library/jest-dom`, `jest-canvas-mock` (Chart.js needs it), a `ResizeObserver` polyfill, and `toHaveNoViolations`.

**Every suite runs in UTC, set by `jest.global-setup.ts`.** Never set an environment variable in a setup file: Jest gives each test file its own copy of `process.env`, so the assignment changes nothing. `jest.setup.ts` set `TZ=UTC` that way for months, and every suite ran in the machine's zone (#208). A test that needs another zone runs a child process with `TZ` set; see `src/features/data-visualizations/__tests__/viz-helpers.test.ts`.

## Integration tests

`*.int.test.tsx`, colocated in the route's `_components/__tests__/`. These render a page-level client component with providers and assert on real interactions.

Every integration test asserts accessibility:

```tsx
const { container } = renderWithProviders(<MetricsPageClient />);
expect(await axe(container)).toHaveNoViolations();
```

**MSW is per-test, not global.** `jest.integration.setup.ts` starts the server with `onUnhandledRequest: "error"`, and `src/test-utils/msw/handlers.ts` is an **empty array by design**. Every suite declares the requests it expects with `server.use()`; any request that escapes fails immediately.

That is deliberate and stricter than a shared handler list — a test cannot pass while silently depending on a response it never declared. **Write your handlers in the test that needs them.** Add to `handlers.ts` only for a request every integration suite would otherwise repeat.

**Refuse a request with a 4xx, unless its retries are the point.** `api.ts` sends a 5xx, a 429 or a dropped connection three more times, so the error takes 1.5 s to show, longer than `findBy` waits. A hook with its own `retry` adds seconds between tries, which a test client with `retryDelay: 0` removes (`DashboardContent.int.test.tsx`).

**An arrow key needs its option to be registered, not only on screen.** Ariakit learns about a new option on the next animation frame, so on a slow machine a press right after `findByRole` moves nowhere. `pressUntilItMoves` (`src/test-utils/keyboard.ts`) repeats a press that did nothing, and the test then checks where the key led (#363). Where nothing is active yet, press until the option is, as `arrowDownTo` does in `CategorySelect.int.test.tsx` (#362).

## E2E

Cypress, in four folders. The first pair differ in what they may touch (kit `cypress-a11y-e2e`, D-01); the second pair repeat that split with the Content Security Policy enforced by the browser, which Cypress otherwise strips (ADR-0026):

| Folder | Needs | Runs with | In CI |
|---|---|---|---|
| `cypress/e2e/public/` | the app only | `npm run test:e2e` | yes, the `e2e` job, as two steps |
| `cypress/e2e/stack/` | the app, the backend and Mailpit | `npm run test:e2e:stack` | nightly and on dispatch, `frontend-stack-e2e`; not on pull requests |
| `cypress/e2e/csp/` | the app only | `npm run test:e2e:csp` | yes, the `e2e` job |
| `cypress/e2e/csp-stack/` | the app, the backend and Mailpit | `npm run test:e2e:csp:stack` | nightly and on dispatch, `frontend-stack-e2e`; not on pull requests |

The stack pair run in `.github/workflows/stack-e2e.yml`, which builds lakira-backend `dev` from
source and names the backend commit in its summary (kit `stack-suites-in-ci`, D-01). A pull request
is not gated by them, so run them locally when the gate table in `.claude/rules/workflow.md` says
to.

**The folder is the contract.** A spec in `public/` must not call the backend, because the `e2e`
job runs none.
Anything that signs in, or reads an emailed token, goes in `stack/`. How to run it:
`docs/how-to/testing/run-stack-e2e.md`.

**The filename decides the CI step.** `npm run test:e2e` is two scripts run in turn, and CI runs
each as its own step: `test:e2e:a11y` takes every `*.a11y.cy.ts` in `public/`, so an accessibility
failure is named as one in the run, and `test:e2e:public` takes the rest. Name an axe spec
`<name>.a11y.cy.ts` and it lands in the right step with no list to edit.

- **Accessibility:** `cy.visitInTheme(path, theme)` then `cy.checkPageA11y(label)`, from
  `cypress/support/a11y.ts`. It runs axe's WCAG 2.0/2.1 A and AA rules in a real browser, contrast
  included, and fails on any violation. Check both themes (`THEMES`). The rule set and every
  exclusion live in that one file, and each exclusion cites an ADR or a WCAG criterion.
- **Stack helpers**, in `cypress/support/stack.ts`: `preflightStack()` first in every stack spec's
  `before`, then `newUser()`, `registerUser()`, `verifyEmail()` (needed before inviting, since
  lakira-backend #357), `signIn()` / `signInSession()` and `tokenFor()`.
  Users are created fresh per run; no credential is stored anywhere. The helpers refuse to run
  unless the app, backend and Mailpit URLs are all local, and the preflight refuses a backend image
  behind backend `dev`: by commit when the image names one on `/health` (build it with `APP_RELEASE`), else by date (`cypress/support/backend-image.ts`; override `E2E_ALLOW_STALE_BACKEND=1`).
  In CI it refuses any backend but the commit the run built (`E2E_EXPECTED_BACKEND_COMMIT`, #319).
- **A name made from the clock holds any short number sooner or later.** A spec that looks a number up
  by its text names its records without digits, or uses a number with a decimal point (#350).
- **Email templates** are known only to `cypress/support/mailpit.ts`. When the backend changes a
  subject or a link, that file is the one edit.
- **Configuration** is public and goes through `expose` in `cypress.config.ts`, read with
  `Cypress.expose()`. `allowCypressEnv` is off.
- Cypress's default viewport (1000x660) is below the `lg` breakpoint, so specs see the tablet
  layout, bottom navigation bar included.

`cypress/tsconfig.json` is deliberately separate so Chai globals do not collide with Jest matchers. Keep it that way. `npm run typecheck` checks it as a second project, so the specs are typechecked in CI even where they do not run.

## What to test, and where

| Testing | Suite |
|---|---|
| A pure function, mapper, presenter, key factory, util | unit |
| A single component's rendering and interaction | unit |
| A page composing hooks, routing, and multiple components | integration |
| A full user journey across pages, against a running app | e2e |

## Coverage

**Coverage gates, and has since 2026-08-27.** `jest.config.ts` sets global thresholds of 54 % statements / 45 % branches / 48 % functions / 54 % lines, ratcheted on 2026-10-19 to the whole number below measured coverage, less one (measured 55.61 / 46.14 / 49.74 / 55.13), so a real regression fails while normal fluctuation does not.

**Coverage measures source, not tests.** `collectCoverageFrom` excludes `__tests__/`, `*.test.*` and `src/test-utils/` since 2026-10-19. Before that, the unit run counted its own test files as covered source and every integration test file, which it never executes, as uncovered, so adding an integration suite lowered the figure and four new suites failed the gate. The thresholds before that date (42/43/37/41, and 29/29/26/29 before them) were on that basis and do not compare with today's. Per-folder goals live in `coverage-goals.json`:

| Path | Statement goal |
| --- | --- |
| `src/components/ui` | 80 % |
| `src/lib` | 65 % |
| `src/utils` | 50 % |
| `src/features/metric-categories` | 30 % |
| `src/features/metrics` | 15 % |

`npm run coverage:check` carries `--strict` in the script itself, and `.github/workflows/test.yml` runs it — so a folder falling below its goal fails CI.

**Never lower a threshold to make a build pass.** Raise them as suites grow.

The thinnest areas are most feature `hooks/` files, the `mappers.ts` and `presenters/` files, which have no suite of their own, and the retry policy in `src/services/api/api.ts`. The error layer, the proxy, the auth routes and the key factories have suites; extend those. `src/components/ui/` is well covered, roughly one suite per primitive.

## Rules

- Test names: `"<verb> <outcome> when <condition>"`.
- Never assert on implementation details — internal state, hook call counts, class names.
- A test that needs `waitFor` around an assertion that should be synchronous is usually hiding a bug in the component.
- Boundary lint rules are off in test files; that is a convenience, not a licence to import across layers in source.
- Fix a flaky test or delete it. Do not retry it.
- **A regression test must be seen to fail.** Restore the unfixed file from `HEAD` and run it. If
  it cannot be made to fail, say so in the test and the PR, and prove the fix another way: jsdom
  orders effects differently from a browser, and four `withAuth` tests passed against the broken
  component (2026-09-15).
- **A value standing in for a credential is plain and low-entropy** (`"switched-session-token"`),
  unless the code under test parses it; then build the shape at runtime from parts. The secret scan
  reads full history and cannot tell a fixture from a leak: a JWT-shaped string failed it. Amend the
  commit that added one; this repo has no `.gitleaksignore` (2026-09-28).
