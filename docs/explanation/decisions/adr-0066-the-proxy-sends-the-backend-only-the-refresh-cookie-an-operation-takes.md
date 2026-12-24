# ADR-0066 - The proxy sends the backend only the refresh cookie an operation takes

- **Status:** Accepted
- **Date:** 2026-12-20
- **Related:** ADR-0025 (the proxy sets the session cookie), ADR-0062 (the session cookies carry
  `__Host-` and `__Secure-` name prefixes), ADR-0054 (a refresh the backend cannot answer keeps the
  session); amended by [ADR-0073](./adr-0073-the-session-operations-get-the-refresh-cookie.md),
  which adds two operations to the list
- **Origin:** issue #305; lakira-backend #428

---

## Context

lakira-backend #428 made `POST /auth/switch-org` rotate the caller's session. The operation now
takes the caller's refresh cookie, `lakira_refresh`, as a required cookie parameter, answers 401
without it, rotates the refresh token within its family and sets a new refresh cookie. A cookie
that was already rotated revokes the whole family, as on `/auth/refresh`.

The proxy forwarded the browser's `Cookie` header unchanged. In the browser the refresh cookie is
`__Secure-lakira_refresh` (ADR-0062), a name the backend does not read, so the switch answered 401
on every attempt. The refresh call (`src/lib/auth-refresh.ts`) and sign-out
(`src/app/api/auth/logout/route.ts`) already send the cookie under the backend's name; the proxy
was the one hop that did not. The nightly stack suite failed in `invite-and-switch.cy.ts` on
2026-12-19, the first run after #428.

The forwarded header also carried the access token, which the proxy sends as the bearer header,
and the refresh token, to every backend operation, none of which reads either from a cookie.

A switch made with an expired access token gets a 401 first. The proxy then refreshes, which
redeems the browser's refresh token, and retries. If the retry carried the token the refresh had
just redeemed, the backend would read reuse and revoke the family, signing the user out.

## Decision

- The browser's `Cookie` header is never forwarded. `cookie` is in the proxy's
  `FORWARDED_HEADER_BLOCKLIST`, beside the headers that name the client.
- An operation in `REFRESH_COOKIE_API_PATHS` (`src/lib/auth-paths.ts`), today `auth/switch-org`
  alone, is sent `lakira_refresh=<the browser's refresh token>` (`BACKEND_REFRESH_COOKIE_NAME`)
  and nothing else as its cookie. Any other path is sent no cookie.
- The retry after a refresh carries the refresh token the refresh returned. When the refresh
  returned none, the retry carries no cookie, because the original is spent.
- `src/lib/__tests__/auth-paths.test.ts` walks the contract for operations that take
  `lakira_refresh`. Each must be in the list or named as called by this app's own server code:
  `auth/refresh` by `src/lib/auth-refresh.ts`, which coalesces refreshes, and `auth/logout` by the
  logout route.

## Options considered

- **Rename the refresh cookie inside the forwarded header.** It fixes the switch, and still sends
  the access token cookie, the refresh token and every other cookie of this origin to every
  backend operation.
- **A route of its own for the switch, under `/api/auth/*`.** The switch issues a session, which
  the proxy already stores and strips for four operations (ADR-0025). A second route would repeat
  that handling, the error-body filter and the retry, and could drift from them.
- **Send the refresh cookie to every operation.** The token would reach operations that have no
  use for it, and be written to any backend log that records request headers.

## Consequences

- An organization switch works against a backend that includes #428, and rotates the session.
- The backend receives no browser cookie on any proxied path. A backend operation that starts
  reading a cookie needs adding to `REFRESH_COOKIE_API_PATHS` or its own route; the contract test
  fails until it is, for `lakira_refresh`. Another cookie name would need this decision revisited.
- A browser calling `auth/refresh` or `auth/logout` through the proxy is sent no cookie and gets a
  401, as it did before, when the cookie's name did not match. Nothing in the app does.
- The switch is not coalesced the way refreshes are. Two switches sent with the same refresh token
  would redeem it twice and revoke the family. `OrganizationSwitcher` disables its buttons while a
  switch is pending, which is what keeps that from happening.
- A response from a burst of requests, carrying a refresh token the switch has since rotated,
  could reach the browser after the switch's own response and overwrite the newer cookie. The
  switch loads `/dashboard` as a new document straight afterwards (ADR-0020), so the window is
  small, and it is per process, like the coalescing in `src/lib/auth-refresh.ts`.
- The cookie value is copied as the browser sent it, as the refresh and logout calls copy it. A
  value holding a line break makes the outgoing header invalid. The proxy then answers 502 and logs
  `proxy.upstream_unreachable`. Validating the value against the contract's pattern, in one place
  for all three callers, is left for a later change.

## References

- `src/app/api/proxy/[...path]/route.ts`
- `src/lib/auth-paths.ts`, `REFRESH_COOKIE_API_PATHS`
- `docs/reference/routes-and-proxy.md`, "Switching organization"
