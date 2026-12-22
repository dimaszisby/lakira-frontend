---
paths:
  - next.config.ts
  - src/proxy.ts
  - src/app/api/**
  - src/services/api/api.ts
  - cypress.config.ts
  - scripts/perf/**
---

# Environment

Canonical matrix: [`docs/reference/environments.md`](../../docs/reference/environments.md).

## The exposure rule

**Anything prefixed `NEXT_PUBLIC_` is inlined into the client bundle at build time and is readable by anyone who loads the page.** It is not configuration; it is published content.

Before adding one, ask whether the browser genuinely needs it. If a server route can read the value instead, it should. Never put a token, key, secret, or internal hostname behind a `NEXT_PUBLIC_` name — renaming it later does not un-publish the builds that already shipped.

Server-only vars (no prefix) are readable in route handlers, `src/proxy.ts` (the edge gate), server components, and `next.config.ts`. That is where anything sensitive belongs.

## The matrix

| Var | Public | Used by |
|---|---|---|
| `API_URL` | server | `api/proxy/[...path]`, `api/auth/{logout,revive,session}` — the backend base URL |
| `NEXT_PUBLIC_API_BASE_URL` | **public** | proxy fallback; `next.config.ts` derives the CSP `connect-src` origin from it |
| `NEXT_PUBLIC_APP_URL` | **public** | the public origin `resolveAppOrigin()` returns, first candidate; printed by `robots.ts` and `sitemap.ts`; its protocol is the proxy's `X-Forwarded-Proto` to the backend (ADR-0059), so a production image built with `http://` makes a backend that requires HTTPS refuse every call. Server-side calls to `/api/proxy` do not use it since ADR-0050 |
| `NEXT_PUBLIC_SITE_URL` | **public** | public origin, second candidate |
| `NEXT_PUBLIC_VERCEL_URL` | **public** | public origin, third candidate |
| `VERCEL_URL` | server | public origin, fourth candidate (Vercel-injected) |
| `HOST`, `PORT` | server | public origin fallback, defaults `localhost:3000`. `PORT` is also the port of `resolveSelfOrigin()`, `http://127.0.0.1:$PORT`, which server-side calls to `/api/proxy` use (ADR-0050); `next start` and `next dev` set it to the port they bound |
| `HOSTNAME` | server | the address the production image's standalone server binds to, `0.0.0.0` (ADR-0048) |
| `NEXT_OUTPUT` | build | `standalone` makes `next build` emit the self-contained server; only the `Dockerfile` sets it (ADR-0048) |
| `NODE_ENV` | build | dev-only logging; CSP `unsafe-eval` in dev |
| `NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS` | **public** | feature flag, compared `=== "true"`, gates the "generate dummy data" buttons |
| `SENTRY_DSN` | server | `src/lib/monitoring/server.ts` — turns error reporting on; unset means no vendor code loads (ADR-0024) |
| `APP_RELEASE` | server | the release sent with each Sentry event; the backend's name for it |
| `LOG_ACTOR_KEY` | server | `src/lib/log-context.ts`: the secret the log `actor` is an HMAC under; unset or under 32 characters, lines carry no actor and one warning is logged at startup. A secret: never `NEXT_PUBLIC_`, never in the repo (`docs/reference/log-events.md`) |
| `TZ` | test | forced to `UTC` in `jest.global-setup.ts` |
| `CYPRESS_BASE_URL` | CI | Cypress target, default `http://127.0.0.1:3000` |
| `PERF_BASE_URL` | CI | Lighthouse target; must be a local host for the signed-in routes, which register an account |
| `PERF_PUBLIC_ONLY` | local | `1` skips the signed-in Lighthouse routes, for a run without the local stack; read in `scripts/perf/` |
| `E2E_MAILPIT_URL` | local | Cypress stack specs, Mailpit, default `http://localhost:8025`; read in `cypress.config.ts`, exposed as `mailpitUrl` |
| `E2E_BACKEND_URL` | local | Cypress stack preflight, default `http://localhost:8001/api/v1`; exposed as `backendUrl` |
| `E2E_BACKEND_CONTAINER` | local | Cypress stack preflight, the backend container whose image age is checked, default `node_app`; read in `cypress.config.ts` |
| `E2E_ALLOW_STALE_BACKEND` | local | `1` lets a stack run go on against a backend image behind backend `dev`; read in `cypress.config.ts` |

Per environment:

| Env | `API_URL` and `NEXT_PUBLIC_API_BASE_URL` |
|---|---|
| local | `http://localhost:8001/api/v1` |
| staging | not provisioned: the stack on the VPS (ADR-0047). The backend's own staging runs on Render again since lakira-backend #273 (2026-11-07) |
| production | not provisioned; no domain yet |

Keep `API_URL` and `NEXT_PUBLIC_API_BASE_URL` **equal** within an environment. The FE CI secret feeding both is `STAGING_API_BASE_URL`.

## Read env through `src/lib/env.ts`

Do not scatter `process.env` reads through feature code. `src/lib/env.ts` is the one module that touches the environment, and it has two segments:

- **Public** — `clientEnv` and `isDummyActionsEnabled`, covering the `NEXT_PUBLIC_*` vars. Safe to import anywhere.
- **Server** — `getApiBaseUrl()`, `resolveAppOrigin()`, `resolveSelfOrigin()` and `getMonitoringConfig()`. Route handlers, server components, and `src/proxy.ts` only.

Each variable is referenced as a **literal** `process.env.X` inside that module. Next.js substitutes those literals at build time; a dynamic lookup like `process.env[name]` is never substituted and resolves to `undefined`.

Parsing is deliberately lenient — every field is optional and nothing throws at module load — because `npm run build` runs in CI with no environment at all. Values that are genuinely required fail at the point of use instead: `getApiBaseUrl()` throws in production when nothing is configured, rather than interpolating `undefined` into a request URL, and when the URL uses plain `http` to a host that is not private: loopback, a private IP address, `host.docker.internal` or a single-label name ([ADR-0068](../../docs/explanation/decisions/adr-0068-the-hop-to-the-backend-uses-tls-unless-the-backend-is-on-a-private-host.md)).

`NODE_ENV` is exempt and can be read directly.

## Known problems — do not propagate

- **`NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS` is absent from both CI/CD env docs.** Fix that when you next touch them.
- **`next.config.ts` still reads `process.env.NEXT_PUBLIC_API_BASE_URL` directly** to derive the CSP `connect-src` origin. It runs before the app's module graph exists and cannot import from `src/`, so this one read stays raw. Keep it in sync with `.env.example` by hand.

## Resolved (kept for context)

These were live problems and are now fixed; do not reintroduce them.

- The three conflicting local API defaults are gone. **`:8001` won.** It is what `docs/tutorials/getting-started.md` and `docs/how-to/development/run-against-a-local-backend.md` tell you to start the backend on, both validated by running them verbatim, and it avoids the macOS AirPlay clash on the backend's own default of `5000`. The competing `:4000` that appeared in some reference prose is retired. The single dev default now lives in `DEV_API_BASE_URL` in `src/lib/env.ts`.
- `src/app/api/auth/login/route.ts` was deleted on 2026-09-12. It had been unreachable since it was written — login goes through `/api/proxy/auth/login` — so it was a second, divergent login implementation. Its refresh-cookie capture moved into the proxy, which is where login actually runs. (It was also the route that once built `undefined/auth/login`.)
- `.env.example` exists at the repo root, and `.gitignore` carries a `!.env.example` negation so the blanket `.env*` rule does not swallow it.

## Rules for adding a var

1. Decide server-only vs `NEXT_PUBLIC_` using the exposure rule. Default to server-only.
2. Read it in exactly one place and pass the value down. Do not scatter `process.env` reads through feature code.
3. Give it a fallback, or fail loudly at startup. Never let it silently become `undefined` in a URL.
4. Add it to the table above **and** `docs/reference/environments.md`.
5. If it is needed in CI, add it to the workflow; if it is a secret, it goes in GitHub/Vercel secrets and never in the repo.

`.env*` files are gitignored and Claude must not edit them — with one deliberate exception. The global guardrail at `~/.claude/hooks/protect-files.sh` **explicitly allows `.env.example`**, because it is a committed template that holds no secrets. Everything else (`.env`, `.env.local`, …) is blocked; ask the user to make those changes by hand.
