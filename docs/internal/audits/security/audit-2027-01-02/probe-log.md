# Security audit 2027-01-02 — Probe log

- **Audited commit:** `f4553ee535071c57375c26d297de74d47dc3271a`.
- **Procedures:** those of the [2026-11-28 log](../audit-2026-11-28/probe-log.md), which adapted them from
  `mukul975/Anthropic-Cybersecurity-Skills` at `54a7988`. The probe numbers are the same.
- **Disclosure:** this folder is public. A probe that met an unfixed weakness says so and no more.

## Setup

| Item | Value |
| --- | --- |
| Image | built with `docker build` from a clean copy of the audited commit, `sha256:4ebbfc29332e1aef9bd86a22f4edcf20b0792c25146fd35313f3cf6fbfbda5cc`, 78 MB |
| Base image | `node:24.24.0-alpine`, by the digest in `Dockerfile:8` (Alpine 3.25.1) |
| Build arguments | `NEXT_PUBLIC_APP_URL=https://lakira.audit.test`, `NEXT_PUBLIC_API_BASE_URL=http://app:5000/api/v1` |
| Run | published on a random `127.0.0.1` port, on the backend's own Docker network |
| Backend | lakira-backend release `0873e394`, started for this run, with its rate limits off; for some probes a stand-in that records each request it receives and answers by path |
| Reverse proxy's headers | `Host` and `X-Forwarded-Host: lakira.audit.test`, `X-Forwarded-Proto: https`, `X-Forwarded-For: 203.0.113.10`; forging probes changed them on top |
| Users | registered for the run, in a database that lives in memory and was removed with it |
| Scanner | `aquasec/trivy:0.76.2` by the digest of D-02 |

`rp` is `curl -s` with the reverse proxy's headers, as in the last log. The probes ran from a script that
sends the same requests.

## Summary

| Probe | Result | Confirms |
| --- | --- | --- |
| P-01 Security headers | Hold on every kind of response; no `X-Powered-By` | S-20, S-27, S-29 |
| P-02 Host injection | No forged host reaches a redirect, a page or `robots.txt` | T-03 |
| P-03 Open redirect | Every hostile return path ends on this site | N19 |
| P-04 CORS | The backend's CORS headers are not relayed | S-03 |
| P-05 CSRF | All 16 foreign requests refused, none forwarded | S-02 |
| P-06 SSRF and paths | Traversal and scheme injection refused | — |
| P-07 Content type and caching | `charset=utf-8` and `private, no-store`; error bodies filtered | S-26, S-27 |
| P-08 Server surface | No source-control data, no listing, no source maps; `TRACE` is a bare 500 | S-30 (Accepted), S-31 |
| P-09 Sensitive data in URLs | Every form posts; another weakness of this class, details withheld | S-04; S-42 |
| P-10 Image scan and SBOM | No known vulnerability in the image | S-05, S-08 (its scan and SBOM) |
| P-11 Container hardening | The smoke test passes, ten checks | S-05, S-06 |
| P-12 Actions and repository settings | Settings on; every action pinned | S-09 to S-13 |
| P-13 Request size (N20) | Over the cap: 413, nothing forwarded | S-01 |
| P-14 Forwarded headers | The client's own are dropped | S-28 |
| P-15 Sessions | Registration, sign-in, sign-out, the session list | S-18; S-40 |
| P-16 The backend fails (N21) | Revival holds; a read through the proxy does not | S-45 |
| P-17 Two tabs | A create lands in the other organization | S-46 |

## P-01 Security headers

```bash
for u in / /login /dashboard /api/proxy/metrics /robots.txt /nope /.well-known/security.txt \
  /sitemap.xml /manifest.webmanifest; do rp -o /dev/null -D - "http://127.0.0.1:$PORT$u"; done
```

- Every response has HSTS, `nosniff`, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy`.
  Every response with a body has a Content Security Policy; the gate's 307 has no body and none.
- Pages send `private, no-cache, no-store`. None sends `X-Powered-By`.
- 40 requests to `/login` gave 40 different nonces of 16 bytes.
- `/sitemap.xml` is `application/xml` and `/robots.txt` `text/plain`, both without a charset (S-50).

## P-02 Host and forwarded-header injection

`GET /dashboard` with `evil.test` in `Host`, in `X-Forwarded-Host`, and in both: 307 each time, with the
relative `Location: /login?returnUrl=%2Fdashboard`. The name is not in the login page or `robots.txt`.

## P-03 Open redirect

`GET /api/auth/revive?returnUrl=<value>`, signed out. `//evil.test`, `/\evil.test`, `https://evil.test`,
`/.//evil.test` and `javascript:alert(1)` all answer `Location: /login`. `/%09/evil.test` is kept as a path
on this site.

## P-04 CORS

The stand-in backend answers with `Access-Control-Allow-Origin`, `-Credentials` and `-Expose-Headers`.
Through the proxy, with `Origin` set to `https://evil.test`, `null` and `http://localhost:3000`, no
`Access-Control-*` header arrives.

## P-05 CSRF

`POST` with a session cookie to `metric-categories/dummy`, `auth/resend-verification` and `auth/login`
through the proxy, and to `/api/auth/logout`. Each was sent with a foreign `Origin` and `text/plain`, with
`Origin: null`, with `Sec-Fetch-Site: cross-site`, and with `same-site`. All 16 answer 403, change no cookie,
and the backend received nothing. A foreign `GET` with a dead session answers 401 and keeps the cookies.

## P-06 SSRF and path handling

| Path after `/api/proxy/` | Answer |
| --- | --- |
| `%2e%2e/%2e%2e/admin` | 404, not the proxy's |
| `auth%2f..%2f..%2fadmin`, `auth/login/..%2f..%2fx` | 400 |
| `http:%2f%2fevil.test`, `%5c%5cevil.test` | 400 |
| `a%00b` | forwarded as the one segment `a%00b`, under the API base |

## P-07 Content type and caching

A refused sign-in whose backend answer also held `stack` and `sql`, `Cache-Control: public` and no charset
reached the browser as `{"status":"fail","message":"Invalid credentials"}`, `application/json;
charset=utf-8`, `private, no-store`.

## P-08 Server surface

`/.git/HEAD`, `/.env`, `/server.js`, `/package.json`, `/.next/server/app` and `/api`: 404.
`/_next/` and `/_next/static/`: 308 to the path without the slash. No script names a source map, and the
`.map` addresses answer 404. `TRACE` answers a bare 500 (S-30, Accepted) and `TRACK` 400.

## P-09 Sensitive data in URLs

`/login`, `/register`, `/forgot-password` and `/reset-password` each render one form, with `method="post"`,
before any script has run. S-04 holds. The probe also met another weakness of this class: S-42, details
withheld.

## P-10 Image scan and SBOM

```bash
docker run --rm -v <volume>:/w $TRIVY image --input /w/i.tar --scanners vuln --format json
docker run --rm -v <volume>:/w $TRIVY image --input /w/i.tar --format cyclonedx
```

- **Vulnerabilities:** 0 in the Alpine packages, 0 in the Node packages. It was 50 on 2026-11-28.
- **SBOM:** CycloneDX 1.7 with 41 components. It was 187: npm and its packages are gone. Packages bundled
  into the browser's JavaScript, such as `chart.js`, are not in it; the lockfile is their inventory (15.1.2).

## P-11 Container hardening

`SMOKE_IMAGE=<image> bash scripts/image-smoke.sh`: all ten checks pass.

The checks were then broken, in images derived from this one:

| Change | Result |
| --- | --- |
| `USER root` | check 2 fails |
| a file named `npm` on the `PATH` | check 9 fails |
| the app's files owned by `node` | check 10 fails |

## P-12 GitHub Actions and repository settings

Read with `gh api` on 2027-01-02:

- Secret scanning, push protection, Dependabot alerts and security updates, private vulnerability reporting:
  on. Code scanning: runs on `dev`, no open alert. Validity checks stay unavailable, as the last tracker says.
- Workflow token default: `read`. Every workflow sets `contents: read`, and all 15 checkouts set
  `persist-credentials: false`.
- Every remote action is pinned to a commit. The repository setting that would require it is off.
- Open Dependabot alerts: two, `glob`, moderate and low, in a dependency of Sentry, waiting upstream (#458).

## P-13 Request size (N20)

A body of 1 MiB and one byte, to `auth/login` without a session and to `metrics` with an unusable token, each
with `Content-Length` and chunked: 413 four times. The backend received nothing.

## P-14 Forwarded headers

A request with its own `X-Forwarded-Proto: http`, `X-Forwarded-Prefix`, `X-Forwarded-Port`, `Forwarded`,
`X-Real-IP` and `X-Request-Id`. The backend received `x-forwarded-for: 203.0.113.10`, `x-forwarded-proto:
https` and the proxy's own request id, none of the client's values, and no `Cookie` header.

## P-15 Sessions

- Registering answers 201 with no token in the body, and sets `__Host-lakira_token` (`Path=/`, `SameSite=lax`)
  and `__Secure-lakira_refresh` (`Path=/api`, `SameSite=strict`), both `Secure` and `HttpOnly`.
- After sign-out both cookies are cleared, and the refresh token no longer works.
- The session list shows each open session. Another weakness of this class was met: S-40, details withheld.

## P-16 The backend fails (N21)

The stand-in answers 401 to the request and 503 to the refresh.

- `GET /api/auth/revive`: 503, and both cookies are kept. Holds.
- `POST` through the proxy: 502 in 0.02 seconds, cookies kept. Holds.
- `GET` through the proxy: **no answer**, in four tries of 6 to 20 seconds. This is S-45 (#467).

## P-17 Two tabs

One user in two organizations, with one cookie jar as two tabs share it: switch to the second organization, then
send the create that a page of the first one sends. The metric is in the second organization's list and not
in the first's (S-46, #468).

## Each fix, broken once

In a throwaway copy of the audited commit, one control at a time was broken and the tests that guard it were
run. All 23 runs failed, as they should.

| Finding | What was broken | Tests |
| --- | --- | --- |
| S-01 | Body limit | 5 of 119 fail |
| S-02 | Origin check, proxy | 9 of 119 fail |
| S-02 | Origin check, sign-out | 4 of 18 fail |
| S-02 | Foreign request keeps the session | 2 of 119 fail |
| S-03 | CORS headers | 3 of 119 fail |
| S-14 | Session cookie prefix | 1 of 4 fail |
| S-14 | Refresh cookie prefix | 1 of 4 fail |
| S-15 | Password of 8 | 4 of 117 fail |
| S-16 | Change-password card | 1 of 11 fail |
| S-18 | Session list | 1 of 11 fail |
| S-19 | Sign-out loads a document | 1 of 6 fail |
| S-20 | Nonce of 128 bits | 2 of 16 fail |
| S-21 | No-eval | 7 of 12 fail |
| S-22 | Https to the backend | 15 of 55 fail |
| S-23 | Refresh follows no redirect | 2 of 65 fail |
| S-23 | Sign-out follows no redirect | 1 of 18 fail |
| S-24 | Failed sign-in is logged | 5 of 126 fail |
| S-26 | No-store | 3 of 119 fail |
| S-27 | Charset | 6 of 121 fail |
| S-28 | Forwarded headers | 1 of 119 fail |
| S-29 | X-Powered-By | 1 of 1 fail |
| S-31 | Security.txt | 2 of 4 fail |
| S-32 | Username rule | 6 of 117 fail |

Also broken: a `<form>` without `method="post"` fails lint (S-04), and the three image changes of P-11 (S-05,
S-06). With nothing to break here: S-07 (read in `Dockerfile:8`), S-09 to S-13 (workflow files and settings, P-12;
nothing in this repository would fail), S-17 (lakira-backend's), S-25 and S-33 (documents). The CI scan
of S-08 was not broken; it ran and passed on the audited commit.
