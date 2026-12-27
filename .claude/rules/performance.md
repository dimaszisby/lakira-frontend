---
paths:
  - src/app/**
  - src/components/**
  - src/features/**
  - next.config.ts
  - scripts/perf/**
---

# Performance

Human baseline: [`docs/reference/performance-budget.md`](../../docs/reference/performance-budget.md).
Machine-enforced thresholds: `scripts/perf/performance-thresholds.json`.

## The budgets

Two sets exist, and they disagree. The doc states the aspiration; the JSON is what actually fails CI.

| Metric | Doc target (p75) | Enforced in CI |
|---|---|---|
| LCP | ≤ 2.5s (soft 3.0s) | 3600 ms |
| CLS | ≤ 0.1 | 0.15 |
| INP | ≤ 200 ms (soft 300 ms) | 300 ms |
| Lighthouse performance | — | ≥ 70 |
| Lighthouse accessibility | — | ≥ 90 |
| Lighthouse best-practices | — | ≥ 90 |
| Total JS | — | ≤ 3,000,000 bytes |
| Largest chunk | — | ≤ 300,000 bytes |

Aim at the doc targets. The JSON is the floor, not the goal. Routes audited: `/`, `/login` and `/register` (`routes`), and `/dashboard` and `/metrics` signed in (`signedInRoutes`), since 2026-11-06. The signed-in routes are measured as a user registered for the run, with one category and three metrics of fourteen days' logs seeded through `/api/proxy`, against a backend built in the job from lakira-backend `dev` ([ADR-0046](../../docs/explanation/decisions/adr-0046-signed-in-routes-are-measured-against-a-backend-built-in-the-job.md), `scripts/perf/signed-in-session.ts`). Before then they were not measured: with no session they redirected to `/login`, and were scored as the login page.

How the Lighthouse gate reads a result:

- **Median of three runs per route.** A single Lighthouse run is noisy — on 2026-09-24 the same commit scored 58 and then 81 on `/`. One failing run is not a regression; a failing median is. Do not reduce `runsPerRoute` to speed the job up.
- **A redirect fails the route.** If a route's final URL differs from the one requested, the run fails with `REDIRECTED`, rather than scoring the page it landed on. For a signed-in route this is the session check: one that lost its session lands on `/login` or `/api/auth/revive`.
- **Every run of a signed-in route signs in afresh**, and passes the session cookie to Lighthouse with `--extra-headers`, so the 15-minute access token cannot expire mid-route. With no user, because the backend is down or the app is not on a local host, the signed-in routes fail as `NO SESSION`.
- **Lighthouse is pinned** (`lighthouse.version` in the JSON), so a score cannot move because a new Lighthouse was published. Bump it deliberately, in its own change, and expect scores to shift with it.
- **The Web Vitals come from a fourth run with real throttling** (`--throttling-method=devtools`), saved as `<route>.vitals.json`; `perf:web-vitals` reads LCP, CLS and INP from it. Simulated LCP counts every script requested before first paint, so it read 3.3 to 3.7 s on pages that paint their server-rendered text at 1.7 s, and fell by nothing when 15.5 KB of script was removed (#193, ADR-0046). Do not gate a Web Vital on a simulated run.
- Each route's canonical report (`reports/performance/lighthouse/<route>.json`) is its median-performance simulated run; the individual runs sit beside it as `<route>.run-N.json`.

These are **lab** measurements derived from Lighthouse, not real-user monitoring. RUM is not implemented — do not describe these numbers as field data.

## When it runs

`.github/workflows/performance.yml` runs nightly at 02:00 UTC and on manual dispatch, and on a PR only when it changes the job itself, the backend start it shares, or `scripts/perf/`. **It gates no other PR.** A regression will not block your merge; it will show up the next morning. If a change is likely to move the numbers, run it yourself:

```bash
npm run build && npm run perf:bundle-size
npm run start &          # then, once it is up:
npm run perf:lighthouse && npm run perf:web-vitals
```

The signed-in routes need the local stack (`docs/how-to/testing/run-stack-e2e.md`), and the app built with `NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000`, as `performance.yml` does. Server-side prefetches no longer depend on it: they reach the proxy on loopback (ADR-0050). Without the stack, set `PERF_PUBLIC_ONLY=1` on both perf commands; the signed-in routes are then reported as skipped.

## What actually costs money here

- **Client-component creep.** A `"use client"` at the top of a layout pulls its whole subtree into the client bundle. Push the boundary as deep as possible: server components fetch, client components interact. This is the largest single lever in an App Router codebase.
- **Chart.js.** `chart.js` + `react-chartjs-2` + the date adapter are heavy and only needed on visualisation routes. Load them with `next/dynamic` and `ssr: false`; never import them into shared layout code.
- **`framer-motion`** is likewise heavy. Prefer CSS transitions — `--btn-transition` and friends exist in `scales.css` — and reserve Framer for animation that CSS genuinely cannot express.
- **Icons.** `@phosphor-icons/react` should be imported per-icon, never as a namespace. (It replaced the unmaintained `phosphor-react` on 2026-09-15; the icon names are unchanged, so imports differ only in the package specifier.)
- **Fonts.** Two fonts are already loaded via `next/font/local` with `display: "swap"`: Quicksand whole (52.7 KB) and Plus Jakarta Sans as a Latin subset (27.3 KB), both preloaded. A third needs a justification. See `src/app/_fonts/README.md`.
- **`date-fns`** — import the specific function, not the package root.

## Rendering

- Default to server components. Add `"use client"` only when a hook or event handler requires it.
- Reserve layout space for anything that loads late — images, charts, async lists. CLS is mostly unreserved space.
- **Something that may appear above other content is loaded with the page, on the server**, so both are drawn together. Asked for from the browser, the dashboard's email notice pushed the cards down by up to 210 px and failed the nightly run (#372). Load it in `page.tsx`, not in the layout: every page with a link to the route prepares its layout in advance, so the request would run there too, and `loading.tsx` cannot show while a layout waits.
- **On a first load, a placeholder is no taller than the shortest thing that can replace it.** A page
  that shrinks while it is scrolled down moves everything on it, and a click then misses: the metric
  page's `loading.tsx` was 231 px too tall, and a tab lost 6 of 96 clicks on a busy machine (#351). A
  list's length is unknown until it loads, so its grey rows are no taller than a list of one: two thin
  ones (`SkeletonLoader` with `count={2}`), not one for each item you expect (#375). The page may grow
  when the list arrives, because nothing is under it.
  When two placeholders follow each other, the second is no shorter than the first. The Logs card is
  at least as tall as the tabs' shared placeholder, through `.metric-tab-card`, so its own grey rows
  only have to fit in it. Jest has no layout: `metric-loading-height.cy.ts` and
  `list-loading-height.cy.ts` measure both.
- **After that, a list keeps the height of what it last showed until the answer is in.** Its grey rows
  are shorter than a message, so "Try again" or another search moved a page that was scrolled to its
  end (#395). Wrap everything the list can show in `KeepHeight`, with the page buttons outside, and add
  the list to `list-keeps-its-place.cy.ts`
  ([ADR-0083](../../docs/explanation/decisions/adr-0083-a-list-keeps-its-height-until-the-answer-is-in.md)).
- `next/image` for images, with explicit dimensions.
- Prefetch deliberately. TanStack Query prefetching on the server needs `getServerAuthHeaders()` or it 401s silently and you pay for a wasted request (see `.claude/rules/data-access.md`).

## Do not

- Do not add `@next/bundle-analyzer` or Lighthouse CI as dependencies to answer a one-off question — `npm run perf:bundle-size` already reports per-chunk sizes into `reports/performance/`.
- Do not raise a threshold in `performance-thresholds.json` to make a build pass. Raising a budget is a decision that needs a `decisions.md` entry.
- Do not memoize speculatively. `memo`, `useMemo`, and `useCallback` have a cost; use them where a profile shows a problem, and follow the naming rule in `.claude/rules/code-style.md` when you do.
