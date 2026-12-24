# ADR-0075 — A refresh carries the browser's User-Agent

- **Status:** Accepted
- **Date:** 2026-12-25
- **Related:** extends
  [ADR-0050](./adr-0050-server-side-calls-carry-the-browsers-address-and-reach-the-proxy-on-loopback.md),
  which sent the browser's address with a refresh; its rules stand
- **Origin:** issue #334, under two days and so without a kit; lakira-backend #469 and its ADR-0131

---

## Context

The Account page lists a user's sessions, so that they can recognize one and end it. The backend
names each by the `User-Agent` of the session's last sign-in, refresh or organization switch.

A sign-in and a switch pass through `/api/proxy`, which forwards the browser's `User-Agent`. A
refresh does not: `src/lib/auth-refresh.ts` calls the backend itself, and sent no `User-Agent`, so
the backend stored Node's own, `node`. An access token lasts 15 minutes, so soon after signing in
every session in the list would have the same useless name.

## Decision

A refresh sends the `User-Agent` of the request that triggered it. `refreshAccessToken` takes the
browser's address and `User-Agent` as one object, so the two strings cannot be swapped.

It is cut at 512 characters, the size of the backend's column. A longer one would make the refresh
fail with a 500, which this app reads as an outage. No `User-Agent` is sent when the browser sent
none, which leaves Node's.

As with the address, a refresh shared by several callers carries that of the one that started it.

## Options considered

- **Send it under a header of this app's own,** to keep it apart from a real client's. Rejected: the
  backend would have to read two headers, and `User-Agent` is already what it stores at sign-in.
- **Remember the name from the sign-in in the backend,** and never update it. Rejected: it is the
  backend's to decide, and a browser that updates would keep its old name for up to 30 days.

## Consequences

- The backend stores nothing new about a browser: it already has this value from the sign-in.
- The value is the browser's own claim and proves nothing. The page shows it as text, and nothing is
  decided by it.
- A session last refreshed before this change is listed as `node` until its next refresh.

## References

- `src/lib/auth-refresh.ts`; `src/app/api/proxy/[...path]/route.ts`; `src/app/api/auth/revive/route.ts`
- `src/lib/__tests__/auth-refresh.test.ts`; `cypress/e2e/stack/sessions.cy.ts`, against the real backend
