# ADR-0057 — The proxy relays no CORS policy

- **Status:** Accepted
- **Date:** 2026-12-07
- **Related:** none superseded. The proxy's other response rules stand:
  [ADR-0034](./adr-0034-the-proxy-forwards-only-the-error-keys-the-frontend-reads.md) for error
  bodies, [ADR-0025](./adr-0025-the-proxy-sets-the-session-cookie.md) for issued
  tokens
- **Origin:** issue #252, under two days and so without a kit; security audit 2026-11-28, S-03

---

## Context

The API proxy (`src/app/api/proxy/[...path]/route.ts`) answers the browser with the backend's
response, its headers included. It already removes the ones that cannot apply to this origin: the
transfer headers, and `Set-Cookie`, which it re-issues against `/api` here.

The backend sets a CORS policy of its own (`Access-Control-Allow-Origin`,
`Access-Control-Allow-Credentials` and the rest), from its `CORS_ORIGIN` list. That policy is
written for the backend's origin. The browser reaches the proxy on the app's origin, same-origin,
and a same-origin request needs no CORS policy at all.

This record sets which CORS policy the app's origin answers with.

## Decision

**The proxy removes every `Access-Control-*` header from a relayed response, and the app's
origin sets no CORS policy.** The headers are removed by prefix, right after `Set-Cookie`, so every
relayed response is covered: a success, an error whose body is filtered, and a relayed `OPTIONS`.
The responses the proxy writes itself never carried backend headers.

Every other backend header still reaches the browser as before, `x-request-id` and
`Cache-Control` among them. That includes `Cross-Origin-Opener-Policy` and
`Cross-Origin-Resource-Policy`, which the backend sends as `same-origin`: those restrict rather
than grant, and stay correct on this origin.

## Options considered

- **Remove the headers by prefix.** Chosen. It covers a header the backend's CORS middleware adds
  later without anyone remembering to list it.
- **Remove a fixed list of the six headers in use today.** Rejected. It goes stale silently: a new
  `Access-Control-*` header would be relayed and nothing would fail.
- **Set the app's own policy for its own origin.** Rejected. Nothing reads the app's API from
  another origin, and the deployed origins are not chosen yet (#161). A policy with no caller is
  surface with no use.
- **Answer `OPTIONS` in the proxy rather than forwarding it, or stop forwarding `Origin` to the
  backend.** Not chosen. Neither is needed once the headers are removed: a relayed preflight grants
  nothing. Not forwarding `Origin` would also change what the backend sees on every request,
  which is the backend's to decide.

## Consequences

- A future cross-origin client of `/api/proxy`, if there is ever one, needs a policy set
  deliberately in the proxy for the app's origin. It cannot inherit the backend's.
- The backend's `CORS_ORIGIN` list governs the backend's own origin only.
- A route handler added later that relays a backend response's headers removes `Access-Control-*`
  too (`.claude/rules/security.md`, Reviewing changes).

## References

- Issue #252; `docs/internal/audits/security/audit-2026-11-28/remediation-tracker.md`, S-03
- `src/app/api/proxy/[...path]/route.ts`; its suite, "the headers a response carries to the
  browser"
- `.claude/rules/security.md`, `.claude/rules/data-access.md`, `docs/reference/routes-and-proxy.md`
