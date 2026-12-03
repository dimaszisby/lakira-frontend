# Security audit 2026-11-28 — Probe log

- **Phase:** 4 of the [plan](security-audit-plan.md#phases), run on 2026-12-02.
- **Audited commit:** `2c09771c1dd8ab565e41c23f8022539146f89e8d`. The image was built from a
  worktree at that commit; nothing else was checked out.
- **Procedures:** adapted from `mukul975/Anthropic-Cybersecurity-Skills` at
  `54a798831d2266a3ca61ce68a7acb80b81160d57` (Apache-2.0), one skill per probe, named in each
  section. Each is rewritten for this app; none was installed or run as published.
- **Disclosure:** this folder is public. A probe that found an unfixed security weakness records its
  class, severity and status only; its commands and responses are in a private draft, and phase 5
  drafts the advisory. Every other probe records its command and result in full.

## Setup

| Item | Value |
| --- | --- |
| Image | built with `docker build` from the worktree, image id `sha256:81425712c926cd603007ac9eb4fc607aa50ec04ab746877e1e5bf39d54b3a8fa`, 77 MB |
| Base image | `node:24-alpine`, resolved to `node@sha256:da569d43a16b0fb87cfd57abdbf55e8bf7175a19683ebca4328bbddb68061a4c` (Alpine 3.24.4) |
| Build arguments | `NEXT_PUBLIC_APP_URL=https://lakira.audit.test`, a public origin unlike the bind address; `NEXT_PUBLIC_API_BASE_URL=http://host.docker.internal:8001/api/v1` |
| Run | published on a random `127.0.0.1` port; `API_URL=http://host.docker.internal:8001/api/v1` |
| Reverse proxy's headers | every request sent `Host: lakira.audit.test`, `X-Forwarded-Host: lakira.audit.test`, `X-Forwarded-Proto: https` and `X-Forwarded-For: 203.0.113.10`, as ADR-0047's proxy would; forging probes changed them on top |
| Backend | lakira-backend's local stack, `/api/v1/health` release `46a3577f6fae8e80cc0dc195ace983ca35a126d1` |
| User | one registered for the run through the image's proxy; its credentials and cookies lived only in the probe's shell and were deleted after |
| Scanner | `aquasec/trivy:0.76.2` at `sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb` (D-02) |

Every `curl` below is run as `rp`, which adds the reverse proxy's headers:

```bash
rp() { curl -s -H 'Host: lakira.audit.test' -H 'X-Forwarded-Host: lakira.audit.test' \
  -H 'X-Forwarded-Proto: https' -H 'X-Forwarded-For: 203.0.113.10' "$@"; }
```

`<token>` and `<refresh>` stand for the run user's cookies.

## Summary

| Probe | Procedure | Result | Rows and threats |
| --- | --- | --- | --- |
| P-01 | Security headers | Headers hold on every route kind; `X-Powered-By` on pages; the proxy's own JSON has no charset | 3.2.1, 3.4.1, 4.1.1; T-02, T-18 |
| P-02 | Host and forwarded-header injection | No forged host reaches a redirect or an absolute URL | T-03; N17 confirmed fixed |
| P-03 | Open redirect | Every hostile return path lands on `/dashboard` | 3.5.3; N19 confirmed fixed |
| P-04 | CORS | A weakness, Medium, details withheld | 3.4.2; T-05 |
| P-05 | CSRF | A weakness, Medium, details withheld | 3.5.1, 3.5.2; T-04, T-07 |
| P-06 | SSRF and path handling | The backend origin never changes; traversal and scheme injection are refused | the TB2 traversal row (Mitigated) |
| P-07 | Content type and caching | Pages send `no-store`; JSON relayed through the proxy sends no `Cache-Control` | 4.1.1, 14.3.2; T-18, T-28 |
| P-08 | Server surface | No source-control metadata, no listing, `TRACE` reflects nothing | 13.4.1, 13.4.3, 13.4.4 |
| P-09 | Sensitive data in URLs | A weakness, Medium, details withheld | 14.2.1; T-33 |
| P-10 | Image scan and SBOM | 50 advisories, none in the app's own dependencies; a 187-component SBOM | 15.1.2, 15.2.1, 15.2.3; T-15, T-34 |
| P-11 | Container hardening | The smoke test passes; the runtime user owns the app's files | 15.2.3; T-34, T-35 |
| P-12 | GitHub Actions hardening | Matches the static grading; repository settings unchanged since D-03 | SLSA appendix; T-11, T-13 |
| N21 | Revival with the backend down | Confirmed fixed | — |

## P-01 Security headers

**Source:** `performing-security-headers-audit` at `54a7988`.

**Procedure:** read the response headers of one request of each kind: a public page, a signed-out
gated page, a proxied API call, an auth route, a static asset, a missing page and a telemetry intake.

```bash
for u in / /login /dashboard /api/proxy/auth/profile /api/auth/revive \
  /_next/static/chunks/3h91xysqxk9fd.js /no-such-page /api/security/csp-report; do
  rp -o /dev/null -D - "http://127.0.0.1:$PORT$u"; done
```

**Result:**

- Every response requested here, of every kind, carries `Strict-Transport-Security: max-age=63072000;
  includeSubDomains; preload`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`,
  `Referrer-Policy: strict-origin-when-cross-origin` and `Permissions-Policy: camera=(),
  microphone=(), geolocation=()`.
- Pages and the 404 carry the per-request policy with a nonce and `'strict-dynamic'`; route
  handlers and static assets carry the static policy.
- Pages and the 404 also send `X-Powered-By: Next.js`. Route handlers do not.
- The proxy's own 401 is `content-type: application/json`, with no charset.
- The one response found without these headers is the server's bare 500 to `TRACE` (P-08).

**Effect:** 3.4.1 and 3.2.1 confirmed Met. T-02 is Open (Info). T-18, with P-07, is Partial.

## P-02 Host and forwarded-header injection

**Source:** `testing-for-host-header-injection` at `54a7988`.

**Procedure:** six combinations of `Host` and `X-Forwarded-Host`: both genuine, both forged, each
forged alone, a forged port suffix, and a forged first entry in a list. Under each, the edge gate's
two redirects (no cookie; a stale cookie), revival, a trailing-slash redirect and sign-out. Then the
sitemap, `robots.txt`, the manifest and two pages, under a forged host, searched for absolute URLs.

```bash
curl -s -o /dev/null -w '%{http_code} %header{location}\n' -H 'Host: evil.example' \
  -H 'X-Forwarded-Host: evil.example' -H 'X-Forwarded-Proto: https' \
  -H 'Cookie: lakira_token=stale' "http://127.0.0.1:$PORT/metrics"
```

**Result:** every `Location` is relative under every combination: `/login?returnUrl=%2Fdashboard`,
`/api/auth/revive?returnUrl=%2Fmetrics`, `/login?returnUrl=%2Fmetrics` and `/login`. The sitemap
and `robots.txt` name only `https://lakira.audit.test`, the build-time origin; no page names the
forged host.

**Effect:** T-03 Mitigated. The gate's `new URL(..., request.url)` (`src/proxy.ts:97`, `:103`) does
not reach the client as an absolute URL. N17 (#218) is confirmed fixed.

## P-03 Open redirect

**Source:** `testing-for-open-redirect-vulnerabilities` at `54a7988`.

**Procedure:** hostile return paths (`//evil.example`, `/%2F/evil.example`, `/\evil.example`,
`https://evil.example`, `%2F%2Fevil.example`, `/%09/evil.example`, `///evil.example`,
`javascript:alert(1)`) at every server-side entry point that reads one: the login and register
pages signed in, the landing page, and revival with a live refresh cookie.

```bash
rp -o /dev/null -w '%{http_code} %header{location}\n' \
  -H 'Cookie: lakira_refresh=<refresh>; lakira_token=stale' \
  "http://127.0.0.1:$PORT/api/auth/revive?returnUrl=%2F%2Fevil.example"
```

**Result:** every hostile value lands on `/dashboard`; safe ones (`/metrics`, `/metrics?x=1`) are
kept. The landing page's links drop a hostile value (`href="/login"`). Each revival with a live
refresh cookie set a new one. After sign-out, a revival with the signed-out refresh cookie lands on
`/login?returnUrl=%2Fmetrics`: sign-out revokes the refresh token.

**Effect:** N19 (#226) is confirmed fixed. 3.5.3 stays Partial: revival is a `GET` that rotates the
refresh token, by design.

## P-04 CORS

**Source:** `testing-cors-misconfiguration` at `54a7988`.

**Procedure:** preflights and requests to the proxy and the auth routes from foreign origins.

**Result:** a weakness. **Severity:** Medium, proposed. **Class:** cross-origin resource sharing at
the API proxy; phase 5 assigns its Top 10:2025 category. Details are withheld (`SECURITY.md`); a private draft carries the commands and responses,
and phase 5 drafts the advisory.

**Effect:** 3.4.2 stays Partial. T-05 is Open.

## P-05 CSRF

**Source:** `performing-csrf-attack-simulation` at `54a7988`.

**Procedure:** signed-in state-changing requests through the proxy and the auth routes, sent as a
cross-site page could send them.

**Result:** a weakness. **Severity:** Medium, proposed. **Class:** cross-site request forgery;
phase 5 assigns its Top 10:2025 category. Details are withheld (`SECURITY.md`); a private draft
carries the commands and responses, and phase 5 drafts the advisory.

**Effect:** 3.5.1 and 3.5.2 stay Partial. T-04 and T-07 stay Partial.

## P-06 SSRF and path handling

**Source:** `performing-ssrf-vulnerability-exploitation` at `54a7988`.

**Procedure:** proxy paths that try to leave the API base or name another host, signed in, sent
with `curl --path-as-is` so the client does not normalise them; then traversal from a public auth
path, signed out.

```bash
rp --path-as-is -o - -w ' %{http_code}\n' -H 'Cookie: lakira_token=<token>' \
  "http://127.0.0.1:$PORT/api/proxy/%2F%2Fevil.example/x"
```

**Result:**

| Path after `/api/proxy` | Answer |
| --- | --- |
| `/../../health`, `/%2e%2e/%2e%2e/health` | 404 page: the server normalises the path before routing |
| `/%2e%2e%2f%2e%2e%2fhealth`, `/%2F%2Fevil.example/x`, `/http:%2F%2Fevil.example/x`, `/%5C%5Cevil.example/x` | 400 `{"error":"Invalid path"}` |
| `/https:/evil.example/x`, `/@evil.example/x`, `/metrics%23frag`, `/metrics%3Fx=1` | the backend's 404 `Route not found`: forwarded as a path under the API base |
| `/metrics?url=http://evil.example` | the backend's 400: an unknown query key |
| Signed out: `/auth/login/..%2F..%2Fmetrics` | 400 `Invalid path` |
| Signed out: `/auth/login/%2e%2e/%2e%2e/metrics`, `/auth/register/../../metrics` | 401: not treated as a public path |

**Effect:** the TB2 traversal row stays Mitigated, now confirmed. No request reached a host other
than the configured backend.

## P-07 Content type and caching

**Source:** our own, with the path variants of `performing-web-cache-deception-attack` at
`54a7988`.

**Procedure:** `Content-Type` and `Cache-Control` of signed-in pages, of JSON relayed through the
proxy, and of the proxy's and auth routes' own answers; then static-looking variants of signed-in
paths.

```bash
rp -o /dev/null -w '%{http_code} [%header{content-type}] [%header{cache-control}]\n' \
  -H 'Cookie: lakira_token=<token>' "http://127.0.0.1:$PORT/api/proxy/auth/profile"
```

**Result:**

| Response | `Content-Type` | `Cache-Control` |
| --- | --- | --- |
| `/dashboard`, `/metrics`, `/account`, `/organization`, signed in | `text/html; charset=utf-8` | `private, no-cache, no-store, max-age=0, must-revalidate` |
| `/api/proxy/auth/profile`, `/metric-categories`, `/organizations`, signed in | `application/json; charset=utf-8` | none |
| The proxy's 401, its `Invalid path` 400, sign-out's 200 | `application/json` | none |
| `/dashboard/x.css`, `/dashboard;x.css` | 404 page | `no-store` |
| `/api/proxy/auth/profile.css`, `/api/proxy/auth/profile/x.css` | the backend's 404 JSON, no user data | none |
| `/_next/static/../../dashboard` | the dashboard, normalised | `no-store` |

**Effect:** T-28 and 14.3.2 Partial: signed-in data relayed through the proxy carries no
`Cache-Control`. T-18 and 4.1.1 Partial: the proxy's own JSON has no charset. No cache-deception
variant returned user data under a cacheable header.

## P-08 Server surface

**Source:** our own.

**Procedure:** unusual methods on a page and the proxy; trailing-slash directory paths and common
leak paths; and a listing of the image itself.

```bash
rp -i -X TRACE -H 'Cookie: lakira_token=probe-marker-cookie' -H 'X-Probe: probe-marker-header' \
  "http://127.0.0.1:$PORT/login"
docker run --rm --entrypoint sh <image> -c 'id; ls -la /app; find / -xdev -name .git'
```

**Result:**

- `TRACE` answers 500 with the body `Internal Server Error`, reflecting neither marker. It skips the
  security headers, and the server logs a `TypeError` for each one. `TRACK` and `OPTIONS` on pages
  answer 400; `PUT` and `DELETE` on a page render it (200).
- `/_next/`, `/_next/static/`, `/_next/static/chunks/`, `/public/` and `/fonts/` redirect (308) to the
  slashless path, which answers 404.
- `/.git/HEAD`, `/.git/config`, `/.env`, `/.env.local`, `/package.json`, `/server.js`,
  `/.next/BUILD_ID`, `/.well-known/security.txt` and a `.js.map` answer 404.
- The image has no `.git` anywhere. It carries 44 server-side source maps under `/app/.next/server`,
  which nothing serves.

**Effect:** 13.4.1, 13.4.3 and 13.4.4 confirmed Met. Recorded for phase 5: `TRACE`'s bare 500, and
the absence of `security.txt` (Info).

## P-09 Sensitive data in URLs

**Source:** our own.

**Procedure:** withheld with the result.

**Result:** a weakness. **Severity:** Medium, proposed. **Class:** sensitive data in URLs (ASVS
14.2.1); phase 5 assigns its Top 10:2025 category. Details are withheld (`SECURITY.md`); a private draft carries
them, and phase 5 drafts the advisory.

**Effect:** 14.2.1 moves from Met to Partial. T-33 is added.

## P-10 Image scan and SBOM

**Source:** `scanning-docker-images-with-trivy` and `generating-and-analyzing-sboms` at `54a7988`.

**Procedure:** `docker save` the image, pass the archive to Trivy through a temporary volume, and
run a vulnerability scan and a CycloneDX SBOM.

```bash
docker run --rm -v audit217-trivy:/w aquasec/trivy@sha256:8f6bb947... image \
  --cache-dir /w/cache --input /w/in/image.tar --scanners vuln --format json
docker run --rm -v audit217-trivy:/w aquasec/trivy@sha256:8f6bb947... image \
  --cache-dir /w/cache --skip-db-update --input /w/in/image.tar --format cyclonedx
```

**Result:** 50 advisories: 24 high, 18 medium, 8 low. The database was downloaded on 2026-12-02.

| Where | Advisories | High |
| --- | --- | --- |
| Alpine 3.24.4 packages | 28 | 7: `busybox`, `busybox-binsh` and `ssl_client` (CVE-2026-140044, fixed in 1.37.0-r32); `libcrypto3` and `libssl3` (CVE-2026-107494 and CVE-2026-124709, fixed in 3.5.10-r0 and 3.5.9-r2) |
| npm bundled in the base image, `/usr/local/lib/node_modules/npm` | 22 | 17, all in its `tar` 7.5.22; its `glob` 13.0.6 and `minimatch` 10.2.5 are medium |
| The app's own `node_modules` | 0 | 0 |

The SBOM is CycloneDX 1.7 with 187 components, SHA-256
`e3b4f34c22ed02dc8d5ca8fea098b753db2ca6be4833951b43e317896b02bea7`. It is not committed; whether to
produce one routinely is a phase 5 question.

**Effect:** 15.1.2 stays Not met, now measured. 15.2.1 moves from Met to Partial: `npm audit`
does not see the image. 15.2.3 moves from Met to Partial: npm and corepack are in the runtime
stage, and `node server.js` never runs them. T-34 is added; T-15 stays Open.

## P-11 Container hardening

**Source:** `hardening-docker-containers-for-production` at `54a7988`.

**Procedure:** the repository's own smoke test, run from the audited commit against the audit image,
then the checks it does not make.

```bash
SMOKE_IMAGE=<image> bash scripts/image-smoke.sh
docker run --rm --entrypoint sh <image> -c 'find / -xdev -perm -4000 -type f; touch /app/x; touch /app/.next/x'
```

**Result:**

- The smoke test passes the seven checks that apply to an existing image (check 1, the build and
  its build-argument guard, is skipped under `SMOKE_IMAGE`): it runs as uid 1000, carries no devDependencies, runs
  Node 24 as `.nvmrc` pins, serves pages with a nonce and their static assets, reports healthy, and
  stops on `SIGTERM` (exit 143).
- No setuid binary. `/app` itself is root's and not writable, but `/app/.next` and the files copied
  with `--chown=node:node` (`Dockerfile:47-49`) are the runtime user's.
- The base image is taken by tag (`Dockerfile:7`, `:37`), as phase 3 graded.
- Capabilities, a read-only root filesystem and resource limits are set where the container runs,
  in lakira-backend's Compose stack, and are not graded here.

**Effect:** T-35 is added. T-34 also covers npm and corepack in the runtime stage.

## P-12 GitHub Actions hardening

**Source:** `securing-github-actions-workflows` at `54a7988`.

**Procedure:** the workflows at the audited commit, read for top-level `permissions:`, checkout
credentials, unpinned actions, `pull_request_target`, and untrusted context interpolated into
`run:`; then the repository's settings, read on 2026-12-02.

```bash
gh api repos/dimaszisby/lakira-frontend --jq '{visibility, security_and_analysis}'
gh api repos/dimaszisby/lakira-frontend/private-vulnerability-reporting
gh api repos/dimaszisby/lakira-frontend/actions/permissions/workflow
```

**Result:**

| Workflow | Top-level `permissions:` | Checkouts | `persist-credentials: false` | Unpinned actions |
| --- | --- | --- | --- | --- |
| `dependency-audit.yml` | yes | 1 | 0 | 0 |
| `performance.yml` | yes | 2 | 1 | 0 |
| `release.yml` | yes | 1 | 1 | 0 |
| `stack-e2e.yml` | yes | 2 | 1 | 0 |
| `test.yml` | no | 9 | 1 | 0 |

- No workflow uses `pull_request_target`, and no `run:` step interpolates `github.event` or
  `github.head_ref`.
- The default workflow token is `read`, and workflows cannot approve pull requests.
- Secret scanning, its non-provider patterns, push protection, validity checks and Dependabot
  security updates are all still `disabled`. Private vulnerability reporting is enabled.

**Effect:** the SLSA appendix's Token scope and Checkout rows stand as graded (11 of 15 checkouts
keep credentials). D-03's settings findings are unchanged four days later.

## Fixed findings of the 2026-11-14 run

| Finding | Check | Result |
| --- | --- | --- |
| N17 (#218) | P-02 | Fixed: no absolute redirect, forged host or not |
| N19 (#226) | P-03 | Fixed: hostile return paths land on `/dashboard` |
| N21 (#220) | Revival with a live refresh cookie while `node_app` was paused | Fixed: 503, `cache-control: no-store`, "You're still signed in", and no cookie cleared |
| N22 (#216) | P-12 | Fixed: private vulnerability reporting is enabled |
| N23 (#221) | the three statements, read at `2c09771` in phase 6 | Fixed (#239): `README.md:26` names `:8001`; `docs/reference/accessibility-baseline.md:360` says the stack suite runs nightly; the dummy suite asserts no violations (`src/app/(app)/metrics/_components/__tests__/MetricsPageClient.dummy.int.test.tsx:50`) |
| N24 (#222) | signed-in pages rendered through the image (P-07), and `resolveSelfOrigin` (`src/lib/env.ts:168`) | Fixed: server-side calls reach the proxy on loopback |

N20 is open and is not probed or described here (`SECURITY.md`).

## Carried to phase 5

Each becomes a finding with a Top 10:2025 category, or is closed there.

| From | What | Proposed severity |
| --- | --- | --- |
| P-04 | Withheld | Medium |
| P-05 | Withheld | Medium |
| P-09 | Withheld | Medium |
| P-10, P-11 | Base-image packages with fixed advisories, and npm and corepack in the runtime stage (T-34) | Low |
| P-11 | The runtime user owns the app's files (T-35) | Low |
| P-07 | Signed-in JSON relayed through the proxy carries no `Cache-Control` (T-28) | Low |
| P-01, P-07 | The proxy's own JSON has no charset (T-18) | Low |
| P-01 | `X-Powered-By: Next.js` on pages (T-02) | Info |
| P-08 | `TRACE` answers a bare 500 without the security headers, and logs an error each time | Info |
| P-08 | No `/.well-known/security.txt` | Info |

When the withheld findings get their `S-NN` ids, phase 5 also revisits the grades of 3.4.2, 3.5.1,
3.5.2 and 14.2.1, which stay Partial here against a proposed Medium.

Phase 5 (2026-12-03): P-04 is S-03, P-05 is S-02 and P-09 is S-04, each Medium. The rest are S-05,
S-06, S-26, S-27, S-29, S-30 and S-31 in the [findings log](findings-log.md). 3.5.1 and 14.2.1
moved to Not met; 3.4.2 and 3.5.2 stay Partial.
