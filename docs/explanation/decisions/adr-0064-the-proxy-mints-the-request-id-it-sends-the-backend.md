# ADR-0064 - The proxy mints the request id it sends the backend

- **Status:** Proposed
- **Date:** 2026-12-12
- **Related:** ADR-0063 (the actor, carried in the same request context); lakira-backend ADR-0080
  (the header it honours)
- **Origin:** kit [`security-logging`](../../internal/initiatives/security-logging/README.md),
  D-04; issue #270; security audit 2026-11-28, S-24 (ASVS 5.0.0 16.2.1)

---

## Context

The backend honours an incoming `x-request-id` matching `^[A-Za-z0-9._-]{1,64}$`, writes it on
every line of that request and on its Sentry events, and echoes it on the response. The proxy
dropped a browser-sent `x-request-id`, so a caller could not choose the id on the backend's lines,
and sent none of its own. The backend minted one, which this app read back only on a 5xx. The
frontend's lines and the backend's for one request could not be joined.

## Decision

The proxy, `/api/auth/logout` and `/api/auth/revive` mint a UUID per request in the log context
(`withLogContext(handler, { mintRequestId: true })`). Every line they write carries it as
`requestId`, and every call they make to the backend sends it as `x-request-id`: the proxied call,
its retry after a refresh, the refresh call, and the sign-out call. A browser's own
`x-request-id` is still never forwarded.

## Options considered

- **Forwarding the browser's id.** A caller would choose the id on both services' lines, which the
  proxy refused for that reason.
- **Reading the backend's id back from each response.** Lines written before the response, and
  the unreachable case, would have none.

## Consequences

- One request can be followed from the proxy's lines into the backend's, and the backend's line
  shows whether it accepted the token behind a claimed actor (ADR-0063).
- A proxied request, its refresh and its retry share one id on the backend. A refresh shared by
  concurrent requests carries the first request's id.
- The browser reads the echoed id off a failed response and reports it, so a `client.error` line
  names the request that failed.
- `proxy.upstream_error` no longer reads the id off the response: it is the one this line carries.
- The proxy's own early answers (400, 401, 403, 413, 502) carry no `x-request-id` header, so a user
  cannot quote the id of a request the proxy refused before forwarding it.

## References

- `docs/reference/log-events.md`, "The request id".
- lakira-backend `src/shared/middleware/request-id.ts`.
