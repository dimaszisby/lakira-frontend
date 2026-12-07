# ADR-0056 — State-changing requests must come from the app's origin

- **Status:** Accepted
- **Date:** 2026-12-07
- **Related:** none superseded. It narrows when a failed refresh clears the session, which
  [ADR-0054](./adr-0054-a-refresh-the-backend-cannot-answer-keeps-the-session.md) describes; that
  record's three outcomes of a refresh are unchanged
- **Origin:** issue #251, under two days and so without a kit; security audit 2026-11-28, S-02

---

## Context

The session is a pair of cookies: `lakira_token`, `SameSite=Lax`, and `lakira_refresh`,
`SameSite=Strict` and scoped to `/api` (`.claude/rules/security.md`). The API proxy
(`src/app/api/proxy/[...path]/route.ts`) attaches the first as a bearer token to whatever it
forwards, and `POST /api/auth/logout` and `GET /api/auth/revive` act on both.

Browsers say where a request came from. `Sec-Fetch-Site` (Fetch Metadata) is `same-origin`,
`same-site`, `cross-site` or `none` (the user's own action, such as a typed address), and every
current browser sends it. `Origin` is sent on every `POST`, `PUT`, `PATCH` and `DELETE`, by older
browsers too.

This record sets which requests these routes act on, by where they came from.

## Decision

**A `POST`, `PUT`, `PATCH` or `DELETE` must come from the app's own origin.**
`isCrossOriginUnsafeRequest` (`src/lib/request-origin.ts`) decides:

- `Sec-Fetch-Site`, when present, must be `same-origin` or `none`. `same-site` is refused: a
  sibling subdomain is another origin.
- Without it, `Origin` must parse and its host must equal the request's `Host`. `null`, a value
  that does not parse, another host and a missing `Host` are refused.
- With neither header, the request passes.

The proxy runs the check after the invalid-path 400 and before the session 401 and the body cap,
so it covers the public auth paths too, and a refused request is never read. It answers 403 with
`{ error: "Cross-origin request refused", code: "CROSS_ORIGIN" }`, logs `proxy.cross_origin` with
the path and the method, and forwards nothing. `POST /api/auth/logout` runs the same check first,
and when it refuses it calls no backend and clears no cookie. Safe methods are not checked.

**A refresh that could not have succeeded ends nothing.**

- The proxy keeps both cookies on a 401 that refresh could not rescue when the request's
  `Sec-Fetch-Site` names another site (`isFromAnotherSite`). Such a request never carries the
  `Strict` refresh cookie, so its refresh tested nothing. It still answers 401 with
  `SESSION_EXPIRED`, logged as `proxy.session.kept`. The app's own requests clear both cookies as
  before.
- Revival with no refresh cookie redirects to `/login`, keeping `returnUrl`, with both cookies as
  they were and without calling the backend. `/login` reads an unusable access token as no
  session, so the redirect still terminates.

## Options considered

- **Fetch Metadata, with an `Origin` fallback.** Chosen. It needs no client change and no state,
  and it tells `same-site` apart from `same-origin`, which `SameSite` cookies cannot.
- **Refuse a request with neither header.** Rejected. A forged request needs the victim's
  browser, and a browser always sends one of the two on these methods, so refusing them protects
  nothing. It would break curl, the perf seeding (`scripts/perf/signed-in-session.ts`) and
  Cypress `cy.request`, which send neither. Go's `CrossOriginProtection` takes the same position.
- **Compare `Origin` with the configured public origin (`resolveAppOrigin()`).** Rejected. It
  depends on configuration, and it differs from the address a local or CI run is reached on
  (`localhost` against `127.0.0.1`). `X-Forwarded-Host` is not read either, since a client can
  supply it (#255).
- **Require `Content-Type: application/json` on every unsafe method.** Rejected. Several
  operations take no body, and the protection would rest on the preflight, so on CORS staying
  closed (#252).
- **A CSRF token, or a double-submit cookie.** Rejected. Every client call would change, for no
  protection beyond Fetch Metadata in the browsers the app supports.
- **`SameSite=Strict` on `lakira_token`.** Rejected. Every arrival by a link from another site
  would look signed out, and it does not stop a same-site origin.
- **Refuse a cross-site navigation to revival, rather than not clearing.** Not chosen. Not
  clearing is enough to end nothing, and the user lands where the refusal would have sent them.

## Consequences

- The reverse proxy must pass the browser's `Host` through. That matters only to a browser that
  sends no `Sec-Fetch-Site`; one behind a proxy that sends `Host` with the default port, such as
  `app:443`, is refused, because `URL` drops that port from `Origin`.
- The three browser-report routes (`/api/observability/client-error`,
  `/api/observability/web-vitals`, `/api/security/csp-report`) take `POST` and are not checked.
  They act on no session, so a report sent from another site can do nothing one sent directly
  cannot, and `createTelemetryIntake` caps both.
- A route handler added later that changes state for a session must call
  `isCrossOriginUnsafeRequest` first (`.claude/rules/security.md`, Reviewing changes).
- A user who follows a link from another site after the access token expired reaches `/login`
  with the session intact rather than ended. Reviving them there needs a same-origin hop, which is
  not done here.

## References

- Issue #251; `docs/internal/audits/security/audit-2026-11-28/remediation-tracker.md`, S-02
- `src/lib/request-origin.ts`, `isCrossOriginUnsafeRequest` and `isFromAnotherSite`
- `src/app/api/proxy/[...path]/route.ts`; `src/app/api/auth/logout/route.ts`;
  `src/app/api/auth/revive/route.ts`
- `.claude/rules/security.md`, `.claude/rules/data-access.md`, `docs/reference/routes-and-proxy.md`
