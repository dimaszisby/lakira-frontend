# ADR-0062 — The session cookies carry `__Host-` and `__Secure-` name prefixes

- **Status:** Accepted
- **Date:** 2026-12-09
- **Related:** none superseded. It renames the cookies the session pair has used since kit
  `server-set-session-cookie`; the attributes, `SameSite` choices (ADR-0056) and paths are
  unchanged. Not lakira-backend's ADR-0062, which the generated API types cite
- **Origin:** issue #261, under two days and so without a kit; security audit 2026-11-28, S-14
  (ASVS 5.0.0 3.3.1 and 3.3.3, CWE-384)

---

## Context

The session is two httpOnly cookies on this origin: `lakira_token`, the access token, `Secure`,
`Path=/` and host-only; and `lakira_refresh`, the refresh token, `Secure` and `Path=/api`. Neither
name has a prefix, so a page on a sibling subdomain can set a cookie of the same name for the
parent domain, and the browser sends it here alongside or instead of ours: session fixation (S-14).

The browser enforces two prefixes. A `__Host-` cookie is refused unless it is `Secure`, has
`Path=/` and has no `Domain`, so only this host can set it. A `__Secure-` cookie is refused unless
it is `Secure`, and nothing more.

The refresh cookie's name also did a second job. `REFRESH_COOKIE_NAME` named the cookie the
backend sets and reads (`lakira_refresh`, in its OpenAPI contract) as well as the one this origin
re-issues to the browser (`src/lib/auth-refresh.ts`). The backend's cookie never reaches the
browser: the proxy strips the backend's `Set-Cookie`, and this server sends the backend a `Cookie`
header it builds itself.

## Decision

**The access cookie is `__Host-lakira_token`.** It already met every rule of the prefix.

**The refresh cookie is `__Secure-lakira_refresh`.** `__Host-` would require `Path=/`, which sends
the refresh token with every page navigation and lets a server component rotate it during
rendering, the reason the path is `/api` (`.claude/rules/security.md`).

**The backend's name stays `lakira_refresh`,** as `BACKEND_REFRESH_COOKIE_NAME` in
`src/constants/app.ts`. It is what the refresh and logout calls send upstream and what the
backend's `Set-Cookie` is read for. Only the browser-facing name changed.

**The old names are cleared when this lands.** `src/proxy.ts` runs on every page request; when one
still carries `lakira_token`, the response expires `lakira_token` on `/` and `lakira_refresh` on
`/api`, whatever else the gate decides. The old refresh cookie never reaches a page request, so it
is cleared on the old access cookie's evidence. The two are set and cleared together
(`clearSessionCookies`), so one without the other is not expected; an old refresh cookie on its own
stays until it expires, and nothing reads it.

## Options considered

- **`__Host-` and `__Secure-`, backend name kept.** Chosen.
- **`__Host-` on both, refresh cookie at `Path=/`.** Rejected: it widens where the refresh token
  travels, to buy protection for the cookie an attacker gains least from planting.
- **Ask lakira-backend to rename its cookie.** Rejected: that cookie never reaches the browser, so a
  prefix there protects nothing, and it would couple a contract change to this one.
- **Let the old cookies expire on their own.** Rejected by the issue's acceptance criteria: they
  would sit in browsers for up to 30 days, and the clear costs a few lines.

## Consequences

- **Everyone signed in signs in once more** when this deploys, since nothing reads the old names.
  No deploy exists yet (#194), so today the cost is the developers' local sessions.
- **The refresh cookie is only partly covered.** `__Secure-` stops an insecure origin setting it, not
  a sibling subdomain over HTTPS with `Domain=<parent>; Path=/api`. A planted refresh token is the
  attacker's own, so redeeming it signs the browser in to the attacker's account, the fixation
  `__Host-` closes for the access cookie. ASVS 3.3.3 is met for the access cookie and partly for the
  refresh cookie. Closing it fully means `Path=/`, rejected above.
- **`LEGACY_SESSION_COOKIES` and its use in `src/proxy.ts` are temporary.** Remove both once the
  first deploy (#194) is more than 30 days old, the cookies' maximum lifetime.
- `src/__tests__/cookie-names.test.ts` holds each name to its prefix's rules and fails on a source
  file that spells an old name. `scripts/perf/signed-in-session.ts` keeps its own copy of the
  access cookie's name, checked by its own test.
- The stack suites carry the new cookies through Cypress's cookie jar; they were not run locally for
  this change, so the first nightly `frontend-stack-e2e` run after merge is their check.

## References

- Issue #261; `docs/internal/audits/security/audit-2026-11-28/findings-log.md`, S-14
- `src/constants/app.ts`, `src/lib/auth-refresh.ts`, `src/app/api/auth/logout/route.ts`,
  `src/proxy.ts`
- `.claude/rules/security.md`, Auth and session
