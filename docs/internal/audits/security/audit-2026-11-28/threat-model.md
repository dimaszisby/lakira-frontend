# Security audit 2026-11-28 — Threat model

- **Audited commit:** `2c09771c1dd8ab565e41c23f8022539146f89e8d`. Every `file:line` here is at that
  commit.
- **Method:** STRIDE per trust boundary, after the OWASP threat-modelling process (what are we
  working on, what can go wrong, what are we doing about it, did we do a good job). The trust
  boundaries are the seven of the [plan](security-audit-plan.md#trust-boundaries).
- **The system's picture** is the C4 pair in `docs/explanation/architecture/`
  ([context](../../../../explanation/architecture/c4-context.md),
  [containers](../../../../explanation/architecture/c4-containers.md)). This file draws only the
  data flows and the boundaries, and does not redraw them.

## Assets

| Asset | Where it lives | Why it matters |
| --- | --- | --- |
| Access token | `lakira_token`, httpOnly, `SameSite=Lax`, `Path=/` (`src/constants/app.ts:41-44`) | 15 minutes of the user's identity at the backend |
| Refresh token | `lakira_refresh`, httpOnly, `SameSite=Strict`, `Path=/api` (`src/constants/app.ts:80`, `src/lib/auth-refresh.ts:267-282`, `:295-304`) | 30 days of the user's identity; replay revokes the family |
| The user's data | behind lakira-backend | the reason the tokens matter |
| CSP nonce | per request (`src/lib/csp.ts:24`) | the only thing that lets script run |
| The client address | `X-Forwarded-For`, rewritten by the proxy (`src/lib/client-address.ts:21-31`) | what the backend rate-limits by |
| Log lines | stdout, and Sentry when `SENTRY_DSN` is set | leave the process; must hold no secrets or personal data |
| CI credentials | the `GITHUB_TOKEN` of each workflow run | write access to the repository, if granted |
| The production image | built from `Dockerfile` | what runs for every user |

## Actors

| Actor | Trust |
| --- | --- |
| Anonymous browser | untrusted |
| Signed-in browser | trusted for its own session only |
| Malicious site | untrusted; reaches the app only through the user's browser, cross-site |
| Reverse proxy on the VPS | trusted for `Host`, `X-Forwarded-*` and TLS (ADR-0047, ADR-0049) |
| lakira-backend | trusted; verifies every token and owns authorisation |
| A compromised dependency or action | untrusted code inside the build or the runtime |
| A fork's operator | trusted for their fork; inherits these controls only as far as the fork keeps them |

## Data flows and trust boundaries

```mermaid
flowchart LR
  subgraph Internet["Internet (untrusted)"]
    B["Browser<br/>lakira_token, lakira_refresh"]
    M["Malicious site"]
  end
  subgraph VPS["VPS (ADR-0047)"]
    RP["Reverse proxy<br/>TLS, X-Forwarded-*"]
    subgraph C["Frontend container (ADR-0048)"]
      G["src/proxy.ts<br/>edge gate, CSP nonce"]
      R["Page renderer<br/>server components"]
      P["/api/proxy/[...path]"]
      A["/api/auth/revive, /api/auth/logout"]
      T["Telemetry intakes<br/>client-error, web-vitals, csp-report"]
    end
    BE["lakira-backend /api/v1"]
  end
  S["Sentry (optional, ADR-0024)"]
  subgraph GH["GitHub"]
    CI["Actions workflows"]
    IMG["Production image"]
  end

  B -- "HTTPS" --> RP
  M -. "cross-site requests" .-> RP
  RP -- "TB5: Host, X-Forwarded-*" --> G
  G -- "TB1: pages" --> R
  RP -- "TB2: /api/proxy" --> P
  RP -- "TB3: /api/auth/*" --> A
  RP -- "TB6: unauthenticated beacons" --> T
  R -- "TB4: loopback 127.0.0.1" --> P
  P -- "Bearer, X-Forwarded-For" --> BE
  A -- "refresh cookie" --> BE
  P -. "logger.error" .-> S
  CI -- "TB7: build" --> IMG
  IMG -. "deploy (#194)" .-> C
```

The VPS and its reverse proxy are not provisioned yet (#194). Every statement about TB5 is about
the image and what it trusts, not about a deployed stack.

## How to read the tables

- **Control** is read from the code at the audited commit, not from the rules files.
- **Status:**
  - **Mitigated:** the control answers the threat.
  - **Partial:** it answers part of it, and the row says which part is open.
  - **Open:** no control answers it.
  - **Accepted:** a known residual, with its reason.
  - **Unverified:** the code alone cannot settle it, and a phase 4 probe will.
- **`T-NN`** marks a row that is Partial, Open or Unverified. Phase 3 grades the ASVS requirement it
  touches, and phase 5 turns it into a finding or closes it.
- **Phase 4** (2026-12-02) settled every Unverified row by probe. Each cites its `P-NN` in the
  [probe log](probe-log.md).
- **Phase 5** (2026-12-03) turned every Open, Partial and Accepted `T-NN` into a finding, named
  in the Finding column below and described in the [findings log](findings-log.md). T-03 is
  Mitigated and has none.

## TB1 — Browser to the edge gate (`src/proxy.ts`)

| | Threat | Control | ADR | Status |
| --- | --- | --- | --- | --- |
| S | A forged or unsigned access token passes the gate | The gate checks only that the token decodes and has a future `exp` (`src/lib/jwt.ts:72-83`, `src/proxy.ts:81`); it holds no key. Every data request is verified by the backend | — | Accepted: the gate decides which shell to render, not what data the user sees. Probed in phase 4 (`alg:none`, no `exp`) to confirm nothing beyond the shell is served |
| T | Injected script runs in a page | A per-request nonce with `'strict-dynamic'`, no `'unsafe-inline'` for script (`src/lib/csp.ts:47`, `src/proxy.ts:50-64`) | ADR-0026 | Mitigated |
| T | Injected CSS styles or exfiltrates through selectors | `style-src 'self' 'unsafe-inline'` (`src/lib/csp.ts:61`); what CSS may fetch is limited to known origins instead | ADR-0026, ADR-0030 | Partial, **T-01**: inline style is allowed, by decision (ADR-0030) |
| T | A page is framed for clickjacking | `frame-ancestors 'self'` (`src/lib/csp.ts:66`) and `X-Frame-Options: SAMEORIGIN` (`next.config.ts:64-67`) | — | Mitigated |
| I | The response names the framework and its version | `poweredByHeader` is not set in `next.config.ts:70-86` | — | Open, **T-02**: pages and the 404 page send `X-Powered-By: Next.js`; route handlers do not (P-01) |
| D | Nonce generation on every page | `crypto.randomUUID()` per request (`src/lib/csp.ts:24`) | — | Accepted: constant and cheap |
| E | A protected section is reached by a path the matcher skips | `PROXY_MATCHER` ends each exclusion at a segment boundary (`src/lib/auth-paths.ts:50`); `isProtectedAppPath` matches whole segments (`src/lib/auth-paths.ts:52`) | ADR-0026 | Mitigated |
| T | The sign-in return path sends the user to another site (N19) | `resolveReturnUrl` parses against a placeholder origin and refuses another origin or a `//` path (`src/lib/routes.ts:63-73`) | — | Mitigated (#226); confirmed by P-03 |
| T | A redirect built from `request.url` carries the server's bind address or a forged host (the N17 class) | The gate builds its redirects with `new URL(…, request.url)` (`src/proxy.ts:97`, `:103`) | — | Mitigated, **T-03**: every redirect the image answers is relative, whatever `Host` or `X-Forwarded-Host` says (P-02). Next's own handling does this, and no test in this repository holds it, so a Next upgrade could change it |

## TB2 — Browser to the API proxy, and the proxy to the backend

| | Threat | Control | ADR | Status |
| --- | --- | --- | --- | --- |
| S | A request without a session reaches a secured backend operation | Deny by default: 401 unless the path is in `PUBLIC_API_PATHS` (`src/app/api/proxy/[...path]/route.ts:120-123`, `src/lib/auth-paths.ts:66`, `:104-105`) | ADR-0053 | Mitigated |
| S | The browser supplies its own `Authorization`, `X-Forwarded-For`, `X-Real-IP` or `Forwarded` | They are dropped or overwritten (`src/app/api/proxy/[...path]/route.ts:40-48`, `:125-141`); the address is the rightmost `X-Forwarded-For` entry, and only a bare IP (`src/lib/client-address.ts:21-31`) | ADR-0049 | Mitigated |
| T | A path segment climbs out of the API base, or carries a query or fragment (SSRF, traversal) | Each segment is one opaque component; `.`, `..`, empty and any separator are refused, the rest encoded, and the result checked against the base (`src/lib/auth-paths.ts:127-147`) | — | Mitigated; confirmed by P-06 |
| T | Cross-site request forgery through the API proxy | Graded at ASVS 3.5.1 | — | Partial, **T-04**: probed by P-05; the result is withheld (`SECURITY.md`) and carried by a private draft |
| I | The access token reaches browser JavaScript | Token-issuing responses are rewritten, and the token stored as the cookie (`src/app/api/proxy/[...path]/route.ts:246-264`, `:334-339`) | ADR-0025 | Mitigated |
| I | Backend internals (stack, paths) reach the browser in an error body | Error bodies are rebuilt from an allowlist, capped at 64 KiB (`src/app/api/proxy/[...path]/route.ts:283-309`, `src/lib/proxy-error-body.ts:16`, `:60`) | ADR-0034 | Mitigated |
| I | Cross-origin access to the API proxy (CORS) | Graded at ASVS 3.4.2 | — | Open, **T-05**: probed by P-04; the result is withheld (`SECURITY.md`) and carried by a private draft |
| I | The browser's whole `Cookie` header is forwarded to the backend | `cookie` is not in the blocklist (`src/app/api/proxy/[...path]/route.ts:40-48`) | — | Accepted: the backend is trusted, and needs the refresh cookie on its auth routes |
| D | Resource exhaustion at the API proxy (N20) | — | — | Open, **T-06**: details withheld (`SECURITY.md`); carried to the findings as a private advisory |
| E | A new token-returning operation hands its token to JavaScript | `TOKEN_ISSUING_API_PATHS` (`src/lib/auth-paths.ts:88-97`), compared with the contract by a test | ADR-0025 | Mitigated |
| R | A proxied request leaves no trace | `proxy.*` log events with the path capped at 200 characters (`src/app/api/proxy/[...path]/route.ts:74`, `:96`) | ADR-0027 | Mitigated |

## TB3 — Browser to the auth routes, and those routes to the backend

| | Threat | Control | ADR | Status |
| --- | --- | --- | --- | --- |
| S | A refresh token is replayed, by an honest burst or an attacker | Redemptions are coalesced, and results replayed for 30 seconds (`src/lib/auth-refresh.ts:163-176`); the backend revokes the family on reuse | — | Mitigated |
| T | Revival redirects off-site | The redirect keeps only the parsed path (`src/app/api/auth/revive/route.ts:28-31`), after `authRoutes` refuses another origin (`src/lib/routes.ts:73`) | — | Mitigated |
| T | The outage page carries injected markup | Both links are built by `authRoutes` and HTML-escaped (`src/app/api/auth/revive/route.ts:39-56`); no script | ADR-0054 | Mitigated |
| D | A backend that hangs holds every revival | A 5-second timeout (`src/lib/auth-refresh.ts:94`, `:173`), and an unavailable result remembered for 5 seconds (`:170`) | ADR-0054 | Mitigated |
| E | Cross-site requests to the auth routes | Graded at ASVS 3.5.1 | — | Partial, **T-07**: probed by P-05; the result is withheld (`SECURITY.md`) and carried by a private draft |
| R | A session kept alive by an outage outlives its user's intent | Kept only while the backend cannot answer; "sign in again" is offered (`src/app/api/auth/revive/route.ts:54-80`) | ADR-0054 | Accepted |

## TB4 — Server-side calls on loopback

| | Threat | Control | ADR | Status |
| --- | --- | --- | --- | --- |
| S | A server-side call goes out through the public origin and arrives with the reverse proxy's address | The client's server base URL is `resolveSelfOrigin()` (`src/services/api/api.ts:21`, `src/lib/env.ts:168`), pinned by a test | ADR-0050 | Mitigated (#222) |
| S | A request that reaches the container port directly, around the reverse proxy, writes its own `X-Forwarded-For` | The rightmost entry is trusted (`src/lib/client-address.ts:26`) | ADR-0049 | Accepted on a condition: the port is reachable only through the reverse proxy. Not verifiable until #194 |
| I | A prefetch forwards every cookie to the proxy | `getServerAuthHeaders` builds `Cookie` from all of them (`src/services/api/serverHeaders.ts:19-32`) | ADR-0050 | Accepted: the destination is the same process on loopback |
| T | A tampered token changes the organisation a server prefetch keys its cache by | `getServerOrganizationId` reads an unverified claim (`src/services/api/serverHeaders.ts:46-52`) | ADR-0015 | Accepted: the data is fetched with the token, which the backend verifies; the key only names a per-request cache |

## TB5 — The reverse proxy to the container

| | Threat | Control | ADR | Status |
| --- | --- | --- | --- | --- |
| S | A forged `Host` or `X-Forwarded-Host` is reflected into an absolute URL | Revival answers with a relative `Location` (`src/app/api/auth/revive/route.ts:30-36`); the gate builds absolute URLs (`src/proxy.ts:97`, `:103`), but the `Location` it answers is relative (TB1, T-03) | ADR-0048 | Mitigated: no forged host reached a `Location`, the sitemap or `robots.txt` (P-02). Next's handling, which nothing here enforces |
| E | The process runs as root, or with tools an attacker could use | `USER node` (`Dockerfile:51`), a multi-stage build that copies only the standalone output (`Dockerfile:47-49`) | ADR-0048 | Open, **T-35**: runs as `node` with no setuid binary (P-11), but owns the app's files, `.next` included; capabilities are the Compose stack's to set |
| T | The base image changes under the same tag | `node:24-alpine` by tag (`Dockerfile:7`, `:37`) | ADR-0018 | Partial, **T-08**: no digest pin; ADR-0018's tag check interacts with one |
| I | A secret is baked into the image | Only `NEXT_PUBLIC_*` build arguments, which are public by definition (`Dockerfile:13-29`) | ADR-0048 | Mitigated: the build takes only `NEXT_PUBLIC_*` arguments. Phase 4 ran no secret scan of the image |
| I | Transport is not forced to HTTPS | HSTS is sent (`next.config.ts:52-55`); cookies are `Secure` (`src/constants/app.ts:44`). TLS terminates at the reverse proxy, which does not exist yet | — | Partial: the app's half is Mitigated; the VPS half is N/A until #194 |

## TB6 — The unauthenticated telemetry intakes

| | Threat | Control | ADR | Status |
| --- | --- | --- | --- | --- |
| D | A large body exhausts memory | Read with a byte cap before parsing (`src/lib/telemetry-intake.ts:60`): 8,192, 2,048 and 8,192 bytes (`src/app/api/observability/client-error/route.ts:17`, `src/app/api/observability/web-vitals/route.ts:15`, `src/app/api/security/csp-report/route.ts:18`) | — | Mitigated |
| D | One client floods an intake and suppresses everyone else's reports | A fixed budget per minute per process, not per client (`src/lib/telemetry-intake.ts:48`; 60, 600 and 60 a minute) | — | Accepted, **T-09** kept for the record: a per-client limit waits on a client address the app can trust (TB4) |
| T | A report injects a secret, personal data or a forged line into the logs | Every field is redacted by key, every string scrubbed and cut at 4,096 characters (`src/lib/logger.ts:63-66`, `:84-101`; `src/lib/scrub-text.ts:28-42`); Sentry gets the same (`src/lib/monitoring/server.ts:51`) | ADR-0027 | Mitigated |
| R | Reports are anonymous and can be forged | — | — | Accepted: they are diagnostics, not evidence |

## TB7 — CI to the image

| | Threat | Control | ADR | Status |
| --- | --- | --- | --- | --- |
| T | A third-party action's tag is moved to other code | Every `uses:` is pinned to a commit SHA; Dependabot updates the pins weekly (`.github/dependabot.yml:6-9`); only `actions/*` and one local composite action are used | — | Mitigated |
| E | A job's `GITHUB_TOKEN` can write when it needs only to read | `.github/workflows/dependency-audit.yml:20`, `.github/workflows/performance.yml:26`, `.github/workflows/release.yml:21` and `.github/workflows/stack-e2e.yml:30` set `permissions:`; `test.yml` has none at workflow level and sets it on two jobs (`:311`, `:329`). The repository default is `read` (`gh api …/actions/permissions/workflow`) | — | Partial, **T-10**: `test.yml` rests on a repository setting a fork may not share |
| I | A later step reads the checkout's persisted credentials | 4 of 15 `actions/checkout` steps set `persist-credentials: false` | — | Partial, **T-11** |
| T | An event field is interpolated into a shell step (script injection) | No `${{ github.event.* }}` in any workflow or the composite action; no `pull_request_target` or `workflow_run` trigger | — | Mitigated |
| T | A dependency's install script runs in CI or on a developer machine | `allowScripts` allows `cypress` only (`package.json:131-136`) | ADR-0019 | Mitigated |
| T | A dependency with a known vulnerability ships | `npm audit` on production dependencies blocks every PR (`.github/workflows/test.yml:279`); the nightly `dependency-audit` covers all; Dependabot alerts are on. Dependabot security updates are off, and `dependabot.yml` has no `npm` entry | ADR-0023 | Partial, **T-12** |
| I | A secret is committed | `gitleaks` on full history, every push and PR (`.github/workflows/test.yml:325`). GitHub secret scanning and push protection are off (D-03) | — | Partial, **T-13** |
| T | A code-level weakness ships unnoticed between audits | Lint and type rules; no code scanning (`gh api …/code-scanning/default-setup` answers `not-configured`) | — | Open, **T-14** |
| T | The image carries a vulnerable package, or its contents cannot be listed | `docker:smoke` checks the user, devDependencies and Node major (`scripts/image-smoke.sh:8-17`); nothing scans the image, emits an SBOM or attests provenance | ADR-0048 | Open, **T-15**: measured once by P-10 (T-34) |
| E | A release job's write token is misused | `contents: write` on that one job only (`.github/workflows/release.yml:29-30`), on push to `main` | — | Mitigated |

## Carried to the control matrix

| Id | Boundary | Status | Settled by | Finding |
| --- | --- | --- | --- | --- |
| T-01 | TB1 | Partial | grading (ASVS V3) | S-34 |
| T-02 | TB1 | Open | P-01: `X-Powered-By` on pages | S-29 |
| T-03 | TB1, TB5 | Mitigated | P-02 | — |
| T-04 | TB2 | Partial | P-05, details withheld | S-02 |
| T-05 | TB2 | Open | P-04, details withheld | S-03 |
| T-06 | TB2 | Open | N20, private | S-01 |
| T-07 | TB3 | Partial | P-05 | S-02 |
| T-08 | TB5 | Partial | grading (ASVS V15), and a decision with ADR-0018 | S-07 |
| T-09 | TB6 | Accepted | record only | S-36 |
| T-10 | TB7 | Partial | grading (SLSA appendix) | S-09 |
| T-11 | TB7 | Partial | grading (SLSA appendix) | S-10 |
| T-12 | TB7 | Partial | grading (ASVS V15) | S-11 |
| T-13 | TB7 | Partial | grading (NIST CSF appendix), D-03 | S-12 |
| T-14 | TB7 | Open | grading (NIST CSF appendix) | S-13 |
| T-15 | TB7 | Open | P-10: measured once; nothing scans routinely | S-08 |

### Added while grading the control matrix (phase 3)

These came out of the ASVS rows rather than the STRIDE tables. Each names the row that found it.

| Id | Boundary | Threat | Status | Found at | Finding |
| --- | --- | --- | --- | --- | --- |
| T-16 | TB7 | Dynamic code execution is not forbidden by lint: `eslint-plugin-security` is loaded with no rule on, and `no-eval`, `no-implied-eval` and `no-new-func` are unset (`eslint.config.mjs:120`, `:275`). The production CSP blocks eval at runtime | Partial | 1.3.2 | S-21 |
| T-17 | TB1 | Neither cookie name has a `__Host-` or `__Secure-` prefix (`src/constants/app.ts:28`, `:70`), so a sibling subdomain could plant a cookie of the same name (session fixation); `__Host-` would refuse it | Partial | 3.3.1, 3.3.3 | S-14 |
| T-18 | TB2 | JSON responses may lack a charset, and the proxy relays the backend's `Content-Type` as sent | Partial: JSON relayed from the backend carries `charset=utf-8`; the proxy's and the auth routes' own JSON does not (P-01, P-07) | 3.2.1, 4.1.1 | S-27 |
| T-19 | TB2 | The proxy passes `X-Forwarded-Host` and `X-Forwarded-Proto` to the backend as received (`src/app/api/proxy/[...path]/route.ts:125-129`); safe only while the reverse proxy overwrites them | Partial | 4.1.3 | S-28 |
| T-20 | TB3 | The password minimum is 6 characters, in the contract and the client (`src/constants/zod-rules.ts:41`); ASVS asks for 8. Owned by lakira-backend | Open | 6.2.1 | S-15 |
| T-21 | TB3 | Users cannot change their password: the backend operation exists, the frontend has no form for it | Open | 6.2.2 | S-16 |
| T-22 | TB2 | The username rule is not mirrored on the client (`src/constants/zod-rules.ts:39`), so the backend refuses values the form passed (found in #236) | Partial | 2.2.1 | S-32 |
| T-23 | TB3 | No inactivity timeout: a refresh token stays redeemable for its 30 days whatever the activity (`src/constants/app.ts:83`). Owned by lakira-backend | Open | 7.1.1, 7.3.1 | S-17 |
| T-24 | TB3 | Users cannot see or end their other sessions | Open | 7.5.2 | S-18 |
| T-25 | TB1 | Sign-out clears the cookies and the profile, then navigates client-side (`src/app/(app)/_components/useSignOut.ts:28`): other query data and the router cache stay in memory until a full load, unlike an organisation switch (ADR-0020) | Partial | 14.3.1 | S-19 |
| T-26 | TB2 | The hop to the backend uses whatever scheme `API_URL` names; nothing requires `https` (`src/lib/env.ts:139-155`) | Partial | 12.3.1, 12.3.3 | S-22 |
| T-27 | — | No standing classification of the data the app handles, or of its retention and privacy requirements | Partial | 14.1.1, 14.1.2, 14.2.4 | S-33 |
| T-28 | TB2 | Whether proxied responses and pages carry `Cache-Control` that keeps sensitive data out of the browser cache | Partial: pages send `no-store`; JSON relayed through the proxy carries no `Cache-Control` (P-07) | 14.3.2 | S-26 |
| T-29 | TB7 | No remediation time frame for advisories below high, or in development dependencies (ADR-0023 blocks only high and critical in production ones) | Partial | 15.1.1 | S-25 |
| T-30 | TB3 | The refresh and sign-out calls follow redirects (`fetch`'s default, `src/lib/auth-refresh.ts:88-95`, `src/app/api/auth/logout/route.ts:52-56`), unlike the proxy | Partial | 15.3.2 | S-23 |
| T-31 | TB6 | Logging gaps: no inventory of events, no actor on any line, a failed sign-in is not logged here, and `info` and `warn` lines are not shipped off the host | Partial | 16.1.1, 16.2.1, 16.3.1, 16.4.3 | S-24 |
| T-32 | TB1 | The CSP nonce has 122 random bits, from a UUID (`src/lib/csp.ts:24`); ASVS asks for 128 and names UUIDs as not enough | Open | 11.5.1 | S-20 |

### Added by the probes (phase 4)

| Id | Boundary | Threat | Status | Found at | Finding |
| --- | --- | --- | --- | --- | --- |
| T-33 | — | Sensitive data can reach a URL; details withheld (`SECURITY.md`) and carried by a private draft | Open | 14.2.1, P-09 | S-04 |
| T-34 | TB7 | The runtime image inherits npm and corepack from `node:24-alpine`, which `node server.js` never runs; they carry the image's only vulnerable Node packages, and its Alpine packages have high advisories with fixes the build did not pick up | Open | 15.2.1, 15.2.3, P-10, P-11 | S-05 |
| T-35 | TB5 | The runtime user owns the app's files (`Dockerfile:47-49`, `--chown=node:node`), so a compromised process could rewrite what the server serves | Open | P-11 | S-06 |
