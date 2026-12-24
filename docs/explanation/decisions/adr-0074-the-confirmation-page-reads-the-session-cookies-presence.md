# ADR-0074 — The email confirmation page chooses where to go next by whether a session cookie is present

- **Status:** Accepted
- **Date:** 2026-12-25
- **Related:** ADR-0025 (the session cookie holds the access token, and no client code reads it),
  ADR-0062 (its name)
- **Origin:** issue #331, under two days and so without a kit

---

## Context

The link in the verification email opens `/verify-email`. It told everyone "You can sign in now" and
offered the login page, and most people who open it have just signed up and still have a session.

The page is public, so nothing on it knew whether there is one. Client code cannot tell: the cookie
is `httpOnly`. The page's Server Component can read it, and the browser sends it, because the cookie
is `SameSite=Lax` and opening a link from an email is a top-level `GET`.

The access token in that cookie lasts 15 minutes. The cookie itself lasts 30 days, so that the
refresh flow has something to work with. People often open the email later than 15 minutes.

## Decision

`/verify-email` treats a session cookie that is present as "signed in", whether or not its token has
expired, and passes `hasSession` to `VerifyEmailPanel`. With a session the panel offers the
dashboard; without one it offers the login page, as before.

This decides which link is shown and nothing else. The dashboard is still behind `src/proxy.ts`,
which renews an expired session or sends the user to `/login`.

`EmailVerificationNotice`, now on the dashboard and the Account page, reads the profile itself
instead of taking `emailVerifiedAt`, so its two places cannot disagree. Its one prop, `dismissible`,
adds the close button.

## Options considered

- **`isSessionTokenUsable`, as `/login` and `/register` use.** Those two redirect on the answer, so a
  token the backend rejects must not count, or the user is trapped between two pages. Here it would
  send anyone who took longer than 15 minutes to a login page they do not need.
- **Ask for the profile from the panel.** It is exact, but it is a second request before the page can
  say where to go, and a signed-out visitor, a normal case here, would cause a 401 each time.
- **One "Continue" link to the dashboard for everyone.** The proxy would sort it out. Rejected:
  somebody signed out would press it and meet a login form without being told why.

## Consequences

- A session that has ended on the server, with its cookie still in the browser, is offered the
  dashboard and lands on the login page. That is one extra redirect, not a dead end.
- The session may belong to another account than the address just confirmed. The page says that the
  address is confirmed, which is true, and opens the dashboard of whoever is signed in.
- A mail app that opens links in a browser of its own has no session there, so its user is offered
  the login page, as before.

## References

- Issue #331; `src/app/(auth)/verify-email/page.tsx`; `src/features/auth/components/VerifyEmailPanel.tsx`
- `src/features/auth/components/EmailVerificationNotice.tsx`
- lakira-backend ADR-0101: inviting needs a confirmed address
