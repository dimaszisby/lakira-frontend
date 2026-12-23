# Lakira Frontend - Environments Matrix

## 1. Purpose

This matrix captures FE-relevant CI/CD environment values based on current FE repo behavior plus confirmed backend handoff status.

## 2. Current Status

- The backend has a staging deployment of its own, which this frontend does not use. Its URL and
  setup are in lakira-backend's
  [environments page](https://github.com/dimaszisby/lakira-backend/blob/dev/docs/reference/environments.md);
  its `/health` endpoint says whether it is up.
- Local development runs the backend directly — see
  [`../how-to/development/run-against-a-local-backend.md`](../how-to/development/run-against-a-local-backend.md).
- Hosting is decided: the frontend runs as a container in lakira-backend's staging and production
  Compose stacks on the backend's VPS
  ([ADR-0047](../explanation/decisions/adr-0047-the-frontend-runs-on-the-backends-vps.md)). The VPS
  is not provisioned yet.
- Production backend URL is not available yet.
- FE production domain is not finalized yet: no domain is registered.

## 3. Environment Matrix

> Copy `.env.example` to `.env.local` to get the local column pre-filled.

| Environment | FE URL                                                                        | Backend API URL used by FE                                                                               | Provisioning Source               |
| ----------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `local`     | `http://localhost:3000`                                                       | `http://localhost:8001/api/v1` (the frontend's built-in dev default; start the backend with `PORT=8001`) | `.env.local`                      |
| `ci`        | n/a (runner)                                                                  | Not provided: CI's Cypress runs `cypress/e2e/public/` only, which needs no backend                       | GitHub Actions                    |
| `staging`   | Staging stack on the VPS, not provisioned; the preview environment (ADR-0047) | Staging backend on the same VPS, not provisioned                                                         | lakira-backend Compose (ADR-0047) |
| `prod`      | Production stack on the VPS, not provisioned; no domain yet                   | Backend prod URL not available                                                                           | lakira-backend Compose (ADR-0047) |

## 4. FE Runtime Env Vars Used In Code

- `API_URL`
- `NEXT_PUBLIC_API_BASE_URL`
- `NEXT_PUBLIC_APP_URL`
- `NEXT_PUBLIC_SITE_URL`
- `NEXT_PUBLIC_VERCEL_URL`
- `VERCEL_URL`
- `NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS` (off unless `true`; shows the buttons that create dummy data)
- `SENTRY_DSN` and `APP_RELEASE` (server-only, optional; error monitoring is off without a DSN)
- `LOG_ACTOR_KEY` (server-only secret, optional; log lines carry no actor without it, see
  [log events](./log-events.md))
- `HOST`, `PORT`

Test tooling only, read in `cypress.config.ts` and never by the app:

- `CYPRESS_BASE_URL`: the app Cypress targets, default `http://127.0.0.1:3000`.
- `E2E_MAILPIT_URL`: Mailpit for the stack specs, default `http://localhost:8025`.
- `E2E_BACKEND_URL`: the backend the stack preflight probes, default `http://localhost:8001/api/v1`.
- `E2E_BACKEND_CONTAINER`: the backend's Docker container, whose image age the stack preflight
  checks, default `node_app`.
- `E2E_ALLOW_STALE_BACKEND`: `1` lets a stack run go on against a backend image older than
  backend `dev`, and says so in the output.
- `E2E_EXPECTED_BACKEND_COMMIT`: the commit `/health` must report for the stack specs to run, in
  place of the comparison with backend `dev`. Set in CI by the backend start step, unset elsewhere.

The stack specs refuse to run unless all three URLs are local hosts.

## 5. CI Secrets

Currently required by workflow: **none.** No workflow references a secret (checked 2026-09-24).
Coverage is uploaded as a workflow artifact; there is no Codecov integration.

Not currently required by this FE workflow:

- `STAGING_API_BASE_URL`

The `VERCEL_*` secrets once listed here are not used: the frontend is not hosted on Vercel
(ADR-0047).

## 6. Local Configuration Recommendation

Use explicit local env values to avoid auth/proxy mismatch:

- `API_URL=http://localhost:8001/api/v1`
- `NEXT_PUBLIC_API_BASE_URL=http://localhost:8001/api/v1`

This keeps server route handlers and browser-side API calls aligned.

## 7. Source References

- `.github/workflows/test.yml`
- `package.json`
- `src/app/api/proxy/[...path]/route.ts`
- `src/app/api/auth/revive/route.ts`
- `src/services/api/api.ts`
- `next.config.ts`
