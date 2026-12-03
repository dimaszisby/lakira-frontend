# Security audit 2026-11-28 — Findings log

- **Phase:** 5 of the [plan](security-audit-plan.md#phases), written on 2026-12-03.
- **Audited commit:** `2c09771c1dd8ab565e41c23f8022539146f89e8d`. Every `file:line` is at that
  commit.
- **Sources:** the [threat model](threat-model.md), the [control matrix](control-matrix.md) and the
  [probe log](probe-log.md). Every threat that is Open, Partial or Accepted is carried by exactly one
  finding below, and every matrix row graded Partial or Not met by at least one: a row that names
  several threats, such as PR.PS-02 or DE.CM-09, is carried by each of their findings.
- **Categories:** the OWASP Top 10:2025, read at <https://top10.owasp.org/2025/> on 2026-12-03.
  A CWE is named only where that category's "List of Mapped CWEs" lists it; otherwise the entry
  says the category was chosen by its description.
- **Severity:** High, Medium, Low and Info, as the plan
  [sets them](security-audit-plan.md#severity-of-findings).
- **Labels:** each finding reaches the issue tracker as [D-04](../decisions.md) sets: High
  `sev:P1`, Medium `sev:P2`, Low `sev:P3`, Info none; a security finding `tier:3`, the rest
  `tier:5`.
- **Disclosure:** S-01 to S-04 are security findings that are not fixed. They record class,
  severity, status and Top 10 category only (`SECURITY.md`); their CWEs are in the private
  advisory drafts, with the rest. Each also has a public placeholder issue. Every other finding is
  recorded in full.
- **Remediation:** the [remediation tracker](remediation-tracker.md) holds each finding's owner,
  status and issue.

## Summary

| Severity | Findings | Open | Accepted |
| --- | --- | --- | --- |
| High | 1 | 1 | 0 |
| Medium | 3 | 3 | 0 |
| Low | 26 | 24 | 2 |
| Info | 6 | 6 | 0 |
| **Total** | **36** | **34** | **2** |

| Category | Findings |
| --- | --- |
| A01:2025 Broken Access Control | S-02, S-06, S-23 |
| A02:2025 Security Misconfiguration | S-03, S-27, S-29, S-31 |
| A03:2025 Software Supply Chain Failures | S-05, S-08, S-09, S-10, S-11, S-12, S-13, S-25 |
| A04:2025 Cryptographic Failures | S-20, S-22, S-35 |
| A05:2025 Injection | S-21, S-32, S-34 |
| A06:2025 Insecure Design | S-04, S-26, S-28, S-33, S-36 |
| A07:2025 Authentication Failures | S-14, S-15, S-16, S-17, S-18, S-19 |
| A08:2025 Software or Data Integrity Failures | S-07 |
| A09:2025 Security Logging and Alerting Failures | S-24 |
| A10:2025 Mishandling of Exceptional Conditions | S-01, S-30 |

## Findings

| S | Severity | Category | Status | Threat | Matrix rows | Probe | Issue |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S-01 | High | A10 | Open | T-06 | 15.1.3, 15.2.2 | N20 | #250 |
| S-02 | Medium | A01 | Open | T-04, T-07 | 3.5.1 | P-05 | #251 |
| S-03 | Medium | A02 | Open | T-05 | 3.4.2 | P-04 | #252 |
| S-04 | Medium | A06 | Open | T-33 | 14.2.1 | P-09 | #253 |
| S-05 | Low | A03, CWE-1395 | Open | T-34 | 15.2.1, 15.2.3 | P-10, P-11 | #256 |
| S-06 | Low | A01, CWE-732 | Open | T-35 | — | P-11 | #256 |
| S-07 | Low | A08, CWE-494 | Open | T-08 | PR.PS-02, SLSA Pins | P-11 | #257 |
| S-08 | Low | A03, CWE-1395 | Open | T-15 | 15.1.2, DE.CM-09, SLSA Build L1, Build L2 | P-10 | #258 |
| S-09 | Low | A03 | Open | T-10 | SLSA Token scope | P-12 | #259 |
| S-10 | Low | A03 | Open | T-11 | SLSA Checkout | P-12 | #259 |
| S-11 | Low | A03, CWE-1395 | Open | T-12 | GV.SC, PR.PS-02 | P-12 | #260 |
| S-12 | Low | A03 | Open | T-13 | PR.PS-01, DE.CM-09 | P-12 | #260 |
| S-13 | Low | A03 | Open | T-14 | ID.RA-01 | P-12 | #260 |
| S-14 | Low | A07, CWE-384 | Open | T-17 | 3.3.1, 3.3.3 | — | #261 |
| S-15 | Low | A07, CWE-521 | Open | T-20 | 6.2.1 | — | #263 |
| S-16 | Low | A07 | Open | T-21 | 6.2.2 | — | #262 |
| S-17 | Low | A07, CWE-613 | Open | T-23 | 7.1.1, 7.3.1 | — | #263 |
| S-18 | Low | A07 | Open | T-24 | 7.5.2 | — | #263 |
| S-19 | Low | A07, CWE-613 | Open | T-25 | 14.3.1 | — | #264 |
| S-20 | Low | A04, CWE-331 | Open | T-32 | 11.5.1 | — | #265 |
| S-21 | Low | A05, CWE-95 | Open | T-16 | 1.3.2 | — | #266 |
| S-22 | Low | A04, CWE-319 | Open | T-26 | 12.3.1, 12.3.3, PR.DS-02 | — | #268 |
| S-23 | Low | A01 | Open | T-30 | 15.3.2 | — | #269 |
| S-24 | Low | A09, CWE-778, CWE-223 | Open | T-31 | 16.1.1, 16.2.1, 16.3.1, 16.4.3, PR.PS-04 | — | #270 |
| S-25 | Low | A03, CWE-1395 | Open | T-29 | 15.1.1 | — | #271 |
| S-26 | Low | A06, CWE-525 | Open | T-28 | 14.3.2 | P-07 | #255 |
| S-27 | Low | A02, CWE-16 | Open | T-18 | 4.1.1 | P-01, P-07 | #255 |
| S-28 | Low | A06, CWE-807 | Open | T-19 | 4.1.3 | — | #255 |
| S-29 | Info | A02, CWE-16 | Open | T-02 | — | P-01 | #254 |
| S-30 | Info | A10, CWE-756 | Open | — | 3.4.1 (its exception) | P-08 | #254 |
| S-31 | Info | A02 | Open | — | — | P-08 | #254 |
| S-32 | Info | A05, CWE-20 | Open | T-22 | 2.2.1 | — | #267 |
| S-33 | Info | A06, CWE-657 | Open | T-27 | 14.1.1, 14.1.2, 14.2.4 | — | #271 |
| S-34 | Low | A05, CWE-116 | Accepted | T-01 | — | — | none: ADR-0030 |
| S-35 | Info | A04, CWE-319 | Open | — | 12.2.1 | — | none: #194 carries it |
| S-36 | Low | A06, CWE-799 | Accepted | T-09 | — | — | none: kept for the record |

## Withheld findings

Each records its class, severity and status only. The reproduction is in a private advisory draft;
the placeholder issue says nothing these files do not.

### S-01 — Resource exhaustion at the API proxy (N20)

- **Severity:** High. **Category:** A10:2025, by its description.
- **Status:** Open since the 2026-11-14 SaaS run, which found it (N20, graded P1 there). This run
  did not probe it again.
- **Withheld** (`SECURITY.md`).

### S-02 — Cross-site request forgery

- **Severity:** Medium. **Category:** A01:2025.
- **Status:** Open. Found by P-05.
- **Withheld** (`SECURITY.md`).

### S-03 — CORS at the API proxy

- **Severity:** Medium. **Category:** A02:2025.
- **Status:** Open. Found by P-04.
- **Withheld** (`SECURITY.md`).

### S-04 — Sensitive data in URLs

- **Severity:** Medium. **Category:** A06:2025.
- **Status:** Open. Found by P-09.
- **Withheld** (`SECURITY.md`).

## Public findings

### S-05 — The runtime image carries vulnerable packages it does not need, and others it missed fixes for

- **Severity:** Low. **Category:** A03:2025, CWE-1395.
- **Evidence:** P-10 counted 50 advisories in the image, none in the app's own `node_modules`: 28 in
  Alpine 3.24.4 packages, 7 of them high with fixes available, and 22 in the npm that `node:24-alpine`
  bundles at `/usr/local/lib/node_modules/npm`. P-11: npm and corepack are in the runtime stage,
  and `node server.js` never runs them. `npm audit` does not see the image (15.2.1).
- **Why Low:** neither the vulnerable npm nor its `tar` is reachable from the server, and the Alpine
  advisories need a foothold in the container first.

### S-06 — The runtime user owns the app's files

- **Severity:** Low. **Category:** A01:2025, CWE-732.
- **Evidence:** `Dockerfile:47-49` copies the standalone output with `--chown=node:node`, so
  `/app/.next` and the server's files belong to the user the process runs as (P-11). A compromised
  process could rewrite what the server serves.

### S-07 — The base image is taken by tag, not digest

- **Severity:** Low. **Category:** A08:2025, CWE-494.
- **Evidence:** `node:24-alpine` at `Dockerfile:7` and `:37`. A digest pin interacts with
  ADR-0018's tag check, so the fix starts with a decision.

### S-08 — Nothing scans the image, lists its contents or attests how it was built

- **Severity:** Low. **Category:** A03:2025, CWE-1395.
- **Evidence:** no Trivy step, SBOM or provenance in any workflow (`.github/workflows/test.yml:307-320`).
  P-10 measured the image once; its CycloneDX 1.7 SBOM of 187 components is not committed: a
  snapshot of one build does not maintain an inventory (15.1.2), and the digest in the probe log
  identifies it. SLSA Build L1 and L2 are Not met.

### S-09 — `test.yml` sets no workflow-level token permissions

- **Severity:** Low. **Category:** A03:2025, by its description (least privilege in the build
  pipeline); no mapped CWE fits.
- **Evidence:** `.github/workflows/test.yml` has no top-level `permissions:` and sets it on two jobs
  (`:311`, `:329`), so its other jobs take the repository's default token scope. The other four
  workflows set it.

### S-10 — Most checkouts keep their credentials

- **Severity:** Low. **Category:** A03:2025, by its description; no mapped CWE fits.
- **Evidence:** 4 of 15 `actions/checkout` steps set `persist-credentials: false`; the rest leave the
  token in `.git/config` for every later step.

### S-11 — Dependabot security updates are off, and Dependabot does not watch npm

- **Severity:** Low. **Category:** A03:2025, CWE-1395.
- **Evidence:** the repository setting is `disabled` (D-03, P-12), and `.github/dependabot.yml` has
  no `npm` entry. Advisories still fail the pull request gate (ADR-0023) and the nightly audit.

### S-12 — GitHub secret scanning, its validity checks and push protection are off

- **Severity:** Low. **Category:** A03:2025, by its description; no mapped CWE fits.
- **Evidence:** all three `disabled` (D-03, P-12). `gitleaks` runs over full history on every push
  and pull request (`.github/workflows/test.yml:325`), so a committed secret is caught, but only
  after it is pushed.

### S-13 — Code scanning is not configured

- **Severity:** Low. **Category:** A03:2025, by its description; no mapped CWE fits.
- **Evidence:** `gh api repos/dimaszisby/lakira-frontend/code-scanning/default-setup` answers
  `not-configured` (P-12).

### S-14 — Neither cookie name has a `__Host-` or `__Secure-` prefix

- **Severity:** Low. **Category:** A07:2025, CWE-384.
- **Evidence:** `src/constants/app.ts:28` and `:70`. A sibling subdomain could plant a cookie of the
  same name. `lakira_token` could take `__Host-`; `lakira_refresh`, scoped to `Path=/api`, could
  take `__Secure-`. Renaming a session cookie changes an auth boundary, so the fix owes an ADR.

### S-15 — Passwords may be 6 characters

- **Severity:** Low. **Category:** A07:2025, CWE-521.
- **Evidence:** the contract's minimum is 6 (`docs/reference/api/lakira-backend-openapi.json:1988`),
  and the client mirrors it (`src/constants/zod-rules.ts:41`). ASVS asks for 8. lakira-backend
  owns the rule; the client follows it.

### S-16 — Users cannot change their password

- **Severity:** Low. **Category:** A07:2025, by its description; no mapped CWE fits.
- **Evidence:** the backend offers `POST /auth/change-password`; no frontend form calls it. The
  forgot-password flow is the only way to set a new one.

### S-17 — No inactivity timeout

- **Severity:** Low. **Category:** A07:2025, CWE-613.
- **Evidence:** a refresh token stays redeemable for its 30 days whatever the activity
  (`src/constants/app.ts:83`). lakira-backend owns token lifetime.

### S-18 — Users cannot see or end their other sessions

- **Severity:** Low. **Category:** A07:2025, by its description; no mapped CWE fits.
- **Evidence:** no session list on either side. Needs a backend operation first.

### S-19 — Sign-out leaves query data in memory

- **Severity:** Low. **Category:** A07:2025, CWE-613.
- **Evidence:** sign-out clears the cookies and the profile, then navigates client-side
  (`src/app/(app)/_components/useSignOut.ts:28`). Other query data and the router cache stay in
  memory until a full load, unlike an organisation switch (ADR-0020).

### S-20 — The CSP nonce has 122 random bits

- **Severity:** Low. **Category:** A04:2025, CWE-331.
- **Evidence:** `btoa(crypto.randomUUID())` (`src/lib/csp.ts:24`). A CSPRNG, but a version 4 UUID
  carries 122 random bits, and 11.5.1 asks for 128 and names UUIDs as not qualifying.

### S-21 — Lint does not forbid dynamic code

- **Severity:** Low. **Category:** A05:2025, CWE-95.
- **Evidence:** `eslint-plugin-security` is loaded with no rule on, and `no-eval`,
  `no-implied-eval` and `no-new-func` are unset (`eslint.config.mjs:120`, `:275`). The production
  CSP blocks eval at runtime.

### S-22 — Nothing requires the backend hop to use https

- **Severity:** Low. **Category:** A04:2025, CWE-319.
- **Evidence:** the hop uses whatever scheme `API_URL` names (`src/lib/env.ts:139-155`).

### S-23 — The refresh and sign-out calls follow redirects

- **Severity:** Low. **Category:** A01:2025, by its description; no mapped CWE fits.
- **Evidence:** `fetch`'s default, in the refresh call (`src/lib/auth-refresh.ts:88-95`) and the
  sign-out call (`src/app/api/auth/logout/route.ts:52-56`), unlike the proxy, which sets
  `redirect: "manual"`. Only the backend can send that redirect, which keeps this Low.

### S-24 — Logging gaps

- **Severity:** Low. **Category:** A09:2025, CWE-778, CWE-223.
- **Evidence:** no inventory of logged events, no actor on any line, a failed sign-in is not logged
  here, and `info` and `warn` lines are not shipped off the host (16.1.1, 16.2.1, 16.3.1, 16.4.3).

### S-25 — No remediation time frame below high

- **Severity:** Low. **Category:** A03:2025, CWE-1395.
- **Evidence:** ADR-0023 blocks high and critical advisories in production dependencies; nothing
  sets a time frame for the rest, or for development dependencies (15.1.1).

### S-26 — Signed-in JSON relayed through the proxy carries no `Cache-Control`

- **Severity:** Low. **Category:** A06:2025, CWE-525.
- **Evidence:** P-07: `/api/proxy/auth/profile`, `/metric-categories` and `/organizations`, signed in,
  answer `application/json; charset=utf-8` with no `Cache-Control`. Pages send `no-store`.

### S-27 — The proxy's and the auth routes' own JSON has no charset

- **Severity:** Low. **Category:** A02:2025, CWE-16.
- **Evidence:** P-01 and P-07: the proxy's 401, its `Invalid path` 400 and sign-out's 200 answer
  `content-type: application/json`. JSON relayed from the backend carries `charset=utf-8`.

### S-28 — The proxy passes `X-Forwarded-Host` and `X-Forwarded-Proto` through as received

- **Severity:** Low. **Category:** A06:2025, CWE-807.
- **Evidence:** `src/app/api/proxy/[...path]/route.ts:125-129`. Safe only while the reverse proxy
  overwrites both; that proxy is not deployed yet (#194).

### S-29 — Pages send `X-Powered-By: Next.js`

- **Severity:** Info. **Category:** A02:2025, CWE-16.
- **Evidence:** P-01: pages and the 404 page; route handlers do not. `poweredByHeader` is not set
  (`next.config.ts:70-86`).

### S-30 — `TRACE` answers a bare 500

- **Severity:** Info. **Category:** A10:2025, CWE-756.
- **Evidence:** P-08: `Internal Server Error`, reflecting neither marker, without the security
  headers, and a `TypeError` in the server log each time. No browser can send `TRACE`.

### S-31 — No `security.txt`

- **Severity:** Info. **Category:** A02:2025, by its description; no mapped CWE fits.
- **Evidence:** P-08: `/.well-known/security.txt` answers 404. `SECURITY.md` names the reporting
  route, but only to readers of the repository.

### S-32 — The username rule is not mirrored on the client

- **Severity:** Info. **Category:** A05:2025, CWE-20.
- **Evidence:** `src/constants/zod-rules.ts:39`; the backend refuses values the form passed (found
  in #236).

### S-33 — No standing classification of the data the app handles

- **Severity:** Info. **Category:** A06:2025, CWE-657.
- **Evidence:** no classification of data, or of its retention and privacy requirements (14.1.1,
  14.1.2, 14.2.4).

### S-34 — The CSP allows inline style (Accepted)

- **Severity:** Low. **Category:** A05:2025, CWE-116.
- **Status:** Accepted by ADR-0030: what CSS may fetch is limited to known origins instead
  (`src/lib/csp.ts:61`).

### S-35 — TLS is not provisioned yet

- **Severity:** Info. **Category:** A04:2025, CWE-319.
- **Status:** Open, carried by #194. The app's half of 12.2.1 holds: HSTS on every response and
  `Secure` cookies. The listener is plain HTTP behind a reverse proxy that does not exist yet.

### S-36 — The telemetry intakes' budget is per process, not per client (Accepted)

- **Severity:** Low. **Category:** A06:2025, CWE-799.
- **Status:** Accepted: a per-client limit waits on a client address the app can trust (T-09).

## Gates

Run on 2026-12-03 at 18:17 UTC, on a clean extract of `2c09771` (`git archive`), in the
`node:24` image (Node 24.21.0, npm 11.19.0, as `.nvmrc` pins), in CI's order after
`CYPRESS_INSTALL_BINARY=0 npm ci` (exit 0). The build ran with no environment, as CI's does.

| Gate | Command | Exit | Result |
| --- | --- | --- | --- |
| lint | `npm run lint` | 0 | No warning or error |
| css lint | `npm run lint:css` | 0 | Clean |
| typecheck | `npm run typecheck` | 0 | Clean |
| format | `npm run format` | 0 | Every file formatted |
| unit tests | `npm run test:unit:ci` | 0 | 125 suites, 1,288 tests |
| coverage | `npm run coverage:check` | 0 | Every folder goal met |
| integration | `npm run test:integration` | 0 | 28 suites, 187 tests |
| build | `npm run build` | 0 | Compiled |
| `security:audit` | `npm audit --omit=dev --audit-level=high` | 0 | 0 vulnerabilities in production dependencies |
| `security:audit:full` | `npm audit --audit-level=high` | 1 | 13 in development dependencies: `cross-spawn` critical, `ws` high, 11 moderate (`glob`, `minimatch` among them). Published after the audited commit; #247 tracked them and #249 cleared them on `dev` |
| `api:spec:check` | `npm run api:spec:check` | 1 | Five paths differ from lakira-backend's `dev` (`/auth/logout`, `/auth/refresh`, `/metric-logs/stats`, `/organizations`, `/organizations/{id}/members`): backend #361, #362 and #366 changed the spec after the audited commit, and `dev` has synced them since |
| `api:types:check` | `npm run api:types:check` | 0 | Generated types match the snapshot |
| e2e | `npm run test:e2e:public` | — | Not rerun: passed in CI on this commit (`frontend-ci` run 46122919675, push of 2026-11-28) |
| e2e (a11y) | `npm run test:e2e:a11y` | — | Not rerun: passed in the same run |
| e2e (csp) | `npm run test:e2e:csp` | — | Not rerun: passed in the same run |
| e2e (stack) | `npm run test:e2e:stack` | — | Not rerun: needs the local stack. The nightly `frontend-stack-e2e` run on this commit (46146356427) failed on the invite spec, which had not caught up with backend #357's inviter check; #246 fixed the spec (#248) and the nightly has passed since |
| e2e (csp, stack) | `npm run test:e2e:csp:stack` | — | Not rerun: passed in the same nightly run |

The two that exit 1 read state outside the repository and record what changed after
`2c09771`, not a fault in it. Neither is a finding of this run.
