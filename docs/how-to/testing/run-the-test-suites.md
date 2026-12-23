# Run the test suites

Two Jest configs and a Cypress suite. **The filename decides which one a test belongs to.**

## The suites

```bash
npm run test:unit          # *.test.ts(x), *.spec.ts(x) — excludes *.int.test.*
npm run test:integration   # *.int.test.ts(x) only
npm run test:e2e           # Cypress, headless Electron, public pages: the two scripts below, in turn
npm run test:e2e:public    # the public specs without the accessibility one (a step in CI)
npm run test:e2e:a11y      # axe on every public page, both themes (its own step in CI)
npm run test:e2e:stack     # Cypress against the local backend and Mailpit; see run-stack-e2e.md
npm run test:e2e:csp       # the public pages again, with the Content Security Policy enforced
npm run test:e2e:csp:stack # the signed-in pages with it enforced; needs the local stack
```

| Suite       | Config                       | Setup                                                                                    |
| ----------- | ---------------------------- | ---------------------------------------------------------------------------------------- |
| Unit        | `jest.unit.config.ts`        | `jest.setup.ts` — jest-dom, jest-canvas-mock, jest-axe, ResizeObserver polyfill          |
| Integration | `jest.integration.config.ts` | `jest.integration.setup.ts` — fetch/stream primitives, BroadcastChannel mock, MSW server |
| E2E         | `cypress.config.ts`          | `cypress/support/e2e.ts`                                                                 |

`jest.config.ts` is the shared base both Jest configs extend. `npm run test:coverage:all` runs
everything through it — local convenience only, CI does not use it.

## A single file

```bash
npx jest --config jest.unit.config.ts src/components/ui/__tests__/Card.test.tsx
npx jest --config jest.integration.config.ts path/to/file.int.test.tsx
npx jest --config jest.unit.config.ts -t "renders with default"   # by test name
```

Watch mode: `npm run test:unit:watch`.

## E2E needs a running app

Cypress does not start the server. Either point it at your dev server:

```bash
npm run dev                     # terminal 1
npm run test:e2e                # terminal 2
```

or reproduce what CI does — build, start, then run:

```bash
npm run build && npm run start &
npm run test:e2e
```

Override the target with `CYPRESS_BASE_URL`.

## What CI runs

Every job starts at once, and a pull request needs all of them. The jobs and what each runs are in
[`ci-pipeline/workflows.md`](../../reference/ci-pipeline/workflows.md).

Reproduce the `checks` and `unit` jobs locally:

```bash
npm run lint && npm run lint:css && npm run typecheck && npm run format && npm run test:unit
```

`/pre-push` runs the full sequence.

## Two things that are not what they look like

- **MSW has no shared handlers, on purpose.** `src/test-utils/msw/handlers.ts` is an empty array, and
  the server runs with `onUnhandledRequest: "error"`. Each integration test declares the requests it
  expects with `server.use()`, and any other request fails it.
- **Coverage fails the build in two places.** `jest.config.ts` sets the global thresholds, and
  `npm run coverage:check` holds each folder in `coverage-goals.json` to its own goal. Raise them as
  coverage grows; never lower one to pass.

## Rendering with providers

Use `renderWithProviders` from `src/test-utils/renderWithProviders.tsx` — it supplies the Jotai
Provider and a QueryClient with retries off, and accepts `route` and `initialQueryData`. Rendering a
component that uses a query hook with plain `render` fails with a missing-provider error.

## Related

- [`../../explanation/testing-strategy.md`](../../explanation/testing-strategy.md)
- [`../../reference/commands.md`](../../reference/commands.md)
