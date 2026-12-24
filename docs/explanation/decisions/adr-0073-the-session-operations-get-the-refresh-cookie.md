# ADR-0073 — The two session operations that read the refresh cookie are sent it

- **Status:** Accepted
- **Date:** 2026-12-24
- **Related:** amends
  [ADR-0066](./adr-0066-the-proxy-sends-the-backend-only-the-refresh-cookie-an-operation-takes.md),
  whose list named `auth/switch-org` alone; its rule stands
- **Origin:** issue #263, under two days and so without a kit; lakira-backend #469

---

## Context

lakira-backend #469 lets a user list their sessions and end them. Two of its three operations read
the caller's refresh cookie, `lakira_refresh`:

- `GET /auth/sessions` uses it to mark which session is the caller's. Without it, none is marked.
- `POST /auth/sessions/end-others` uses it to know which session stays. Without the cookie of an
  open session it answers 401 and ends nothing.

`POST /auth/sessions/{id}/end` names the session by its id and does not take the cookie.

The proxy sends that cookie only to an operation in `REFRESH_COOKIE_API_PATHS` (ADR-0066), and a
test fails when the contract has one that is neither in the list nor called by this app's own server
code. So the contract could not be synced without deciding this, and an unsynced contract fails the
`api-contract` check on every open pull request.

## Decision

`auth/sessions` and `auth/sessions/end-others` join `REFRESH_COOKIE_API_PATHS`. They are sent
`lakira_refresh` and nothing else as their cookie, as `auth/switch-org` is.

`auth/sessions/{id}/end` stays off the list. Paths are matched whole, so the two entries do not
cover it.

## Options considered

- **Exempt the two in the test until a page calls them (#334).** The cookie would reach no new
  operation before it is needed. Rejected: the test would then pass while a contract operation is
  known to be broken through the proxy, which is the failure it was written to catch (#305), and
  someone would have to remember to undo it.
- **Routes of their own under `/api/auth/*`.** Rejected for the reason ADR-0066 gives for the
  switch: they would repeat the proxy's refresh, retry and error handling, and could drift from it.

## Consequences

- The backend receives the refresh token on two more operations. Neither rotates it, and listing
  sessions changes nothing, so a repeated or late call cannot end the caller's session.
- Ending the other sessions also needs the current password, so the cookie alone ends nothing.
- No page calls either yet. `cypress/e2e/stack/sessions.cy.ts` asks for the list through the proxy
  against the real backend and expects one session marked as the caller's.

## References

- Issues #263 and #334; lakira-backend #469 and its ADR-0131
- `src/lib/auth-paths.ts`; `src/lib/__tests__/auth-paths.test.ts`
