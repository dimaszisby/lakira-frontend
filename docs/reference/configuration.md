# Configuration

Every environment variable this app reads, where it is read, and what happens when it is absent.

For the per-environment matrix of which value goes where, see
[`environments.md`](./environments.md). For how the proxy uses `API_URL`, see
[`routes-and-proxy.md`](./routes-and-proxy.md).

## Where env is read

`src/lib/env.ts` is the only module that touches `process.env` (apart from `NODE_ENV` checks and
one read in `next.config.ts`, which runs before the app's module graph exists and cannot import
from `src/`).

It has two segments:

| Export                               | Segment                       | Safe to import from                                |
| ------------------------------------ | ----------------------------- | -------------------------------------------------- |
| `clientEnv`, `isDummyActionsEnabled` | Public — `NEXT_PUBLIC_*` only | Anywhere                                           |
| `getApiBaseUrl()`                    | Server                        | Route handlers, server components, `src/proxy.ts`  |
| `resolveAppOrigin()`                 | Server                        | Route handlers, server components, metadata routes |
| `getMonitoringConfig()`              | Server                        | `src/lib/monitoring/server.ts`                     |

Parsing is lenient on purpose: every field is optional and nothing throws at module load, because
`npm run build` runs in CI with no environment set. Required values fail at the point of use
instead — `getApiBaseUrl()` throws in production when nothing is configured, rather than
interpolating `undefined` into a request URL.

Start from the committed template:

```bash
cp .env.example .env.local
```

## The `NEXT_PUBLIC_` rule

Next.js inlines any variable prefixed `NEXT_PUBLIC_` into the client bundle at build time. It is
**readable by anyone who loads the page**, and it is baked in at build, not read at runtime.

Two consequences that are easy to get wrong:

- **Never put a secret behind `NEXT_PUBLIC_`.** There is no such thing as a private
  `NEXT_PUBLIC_` value. A token, key, or connection string with that prefix is published.
- **Changing one requires a rebuild.** Restarting the server does not pick up a new value, because
  the old one is already compiled into the JS that ships.

Server-only variables (no prefix) are read at runtime and never reach the browser. `API_URL` is
deliberately unprefixed for this reason — see below.

**In production the backend URL must use `https`**, or plain `http` only to a private host:
loopback (`localhost`, a name under `.localhost`, `127.0.0.0/8`, `::1`), a private IP address
(`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7`), `host.docker.internal`, or a
single-label name such as the backend's Compose service on the stack's private network. A value that
breaks the rule makes every proxied request answer 500, logged as `proxy.api_base_url_missing`; it
applies to `NEXT_PUBLIC_API_BASE_URL` too when `API_URL` is unset
([ADR-0068](../explanation/decisions/adr-0068-the-hop-to-the-backend-uses-tls-unless-the-backend-is-on-a-private-host.md)).

## Runtime variables

| Variable                           | Scope  | Read by                                            | Default / fallback                       | Notes                                                                                                                                                             |
| ---------------------------------- | ------ | -------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_URL`                          | Server | `src/app/api/proxy/[...path]/route.ts`             | falls back to `NEXT_PUBLIC_API_BASE_URL` | The backend origin the proxy forwards to. Preferred over the public one — it stays server-side. In production: `https`, or `http` to a private host only (above). |
| `NEXT_PUBLIC_API_BASE_URL`         | Client | proxy fallback; `next.config.ts` CSP `connect-src` | `http://localhost:8001/api/v1`           | Also derives the CSP `connect-src` origin, so a wrong value breaks fetches at the browser, not the server.                                                        |
| `NEXT_PUBLIC_APP_URL`              | Client | app URL construction                               | —                                        |                                                                                                                                                                   |
| `NEXT_PUBLIC_SITE_URL`             | Client | canonical site URL                                 | —                                        |                                                                                                                                                                   |
| `NEXT_PUBLIC_VERCEL_URL`           | Client | preview deploy URL                                 | injected by Vercel                       | Preview deployments only.                                                                                                                                         |
| `VERCEL_URL`                       | Server | preview deploy URL                                 | injected by Vercel                       |                                                                                                                                                                   |
| `NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS` | Client | dummy-data mutation hooks                          | off                                      | Gates the `create-dummy` mutations. Keep off outside local development.                                                                                           |
| `NODE_ENV`                         | Server | dev-only diagnostics, test setup                   | set by the toolchain                     | Never set by hand.                                                                                                                                                |
| `HOST` / `PORT`                    | Server | `npm run start`                                    | `localhost` / `3000`                     |                                                                                                                                                                   |
| `HOSTNAME`                         | Server | the production image's `server.js`                 | `0.0.0.0` in the image                   | The address the standalone server binds to. See [`production-image.md`](./production-image.md).                                                                   |
| `SENTRY_DSN`                       | Server | `src/lib/monitoring/server.ts`                     | unset: monitoring is off                 | Turns on error reporting. Never `NEXT_PUBLIC_`; the browser does not talk to Sentry (ADR-0024).                                                                   |
| `APP_RELEASE`                      | Server | `src/lib/monitoring/server.ts`                     | —                                        | Optional. Sent as the release on each Sentry event. Same name as `lakira-backend`.                                                                                |
| `LOG_ACTOR_KEY`                    | Server | `src/lib/log-context.ts`                           | unset: log lines carry no actor          | A secret, at least 32 characters. The log `actor` is an HMAC under it ([log events](./log-events.md)). Never `NEXT_PUBLIC_`.                                      |

## Tooling-only variables

Read by scripts, never by the app:

| Variable                | Read by                             | Purpose                                                                                  |
| ----------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------- |
| `LAKIRA_OPENAPI_URL`    | `scripts/api/sync-openapi-spec.mjs` | Override the spec source URL entirely.                                                   |
| `LAKIRA_OPENAPI_BRANCH` | `scripts/api/sync-openapi-spec.mjs` | Which `lakira-backend` branch to sync from. Defaults to `dev` — see the note below.      |
| `LAKIRA_BACKEND_PATH`   | `scripts/api/sync-openapi-spec.mjs` | Sync from a local backend checkout instead of GitHub.                                    |
| `PERF_BASE_URL`         | `scripts/perf/*.mjs`                | Target for Lighthouse and Web Vitals runs. A local host for the signed-in routes.        |
| `PERF_PUBLIC_ONLY`      | `scripts/perf/*.mjs`                | `1` skips the signed-in routes, for a run without the local stack.                       |
| `CYPRESS_BASE_URL`      | `cypress.config.ts`                 | Target for the e2e suite.                                                                |
| `NEXT_OUTPUT`           | `next.config.ts`                    | `standalone` builds the self-contained server; only the `Dockerfile` sets it (ADR-0048). |

> The spec is read from the backend's `dev` branch, where a contract change lands first. The contract
> this repo generates against can therefore be **ahead of** any deployed backend.
> `LAKIRA_OPENAPI_BRANCH=staging npm run api:spec:check` compares it with what the backend has
> promoted.

## Where secrets are not

- There is no `.env` committed to this repo, and none should be.
- CI uses no secrets. No workflow references one, and none are configured on the repository (checked 2026-09-24). Coverage is uploaded as a workflow artifact, not to Codecov.
- No Vercel secret is used: the frontend is not hosted on Vercel (ADR-0047). Deploys are not
  driven from CI today; the image is built and smoke-tested there, and holds no secret.

## Related

- Security headers and the CSP that `NEXT_PUBLIC_API_BASE_URL` feeds: `next.config.ts`
- The agent-facing summary of this rule: [`../../.claude/rules/environment.md`](../../.claude/rules/environment.md)
