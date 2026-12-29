# ADR-0091: Someone who was removed is told why their session ended

- **Status:** Accepted
- **Date:** 2026-12-29
- **Related:** [ADR-0056](adr-0056-state-changing-requests-must-come-from-the-apps-origin.md), on when cookies are
  cleared; [ADR-0089](adr-0089-signing-in-loads-the-next-page-anew.md), on what follows a sign-in;
  [ADR-0090](adr-0090-a-page-offers-what-the-users-role-allows.md), on roles
- **Issue:** [#426](https://github.com/dimaszisby/lakira-frontend/issues/426)

## Context

A session belongs to one organization. With #426 an owner can remove someone from it in the app. The backend then
refuses that person's access token, and their refresh token too: 401, "Unauthorized: Organization membership inactive".

The app treated this as any session that had ended. The person read "Your session expired", signed in, and was
in another organization, without a word about what had happened. The sign-in form also led them back to the
address they came from, which showed something of the organization they had left.

The backend's answer has no code for this case, only the sentence.

## Decision

**A refused refresh carries the reason when the backend gives this one, and the app says it on the open page and on the
sign-in form.**

- **`refreshAccessToken` recognises it** by the words "Organization membership inactive" in the `message` of a 401. It
  reads the answer up to the size limit for error bodies. The outcome is still `rejected`, with
  `reason: "membership_ended"`.
- **The proxy answers 401 with the code `MEMBERSHIP_ENDED`** in place of `SESSION_EXPIRED`, and clears both cookies as
  before. `handleApiError` has the sentence for it.
- **`/api/auth/revive` leads to `/login?membershipEnded=1`,** without the old address, so signing in leads to the
  dashboard. The form shows the sentence until they sign in, and drops the flag from the address.
- **The sentence is "You are no longer a member of the organization you had open. Sign in again to go on."** It does not
  say "this organization": on the sign-in form there is none, and another tab may have opened another one.
- **Only the refresh decides.** The proxy does not read the reason from the first 401, because the refresh is what
  settles whether a session is over.

## Options considered

- **Leave it at "Your session expired".** Rejected: it is not true, and it hides the one thing the person needs to
  know.
- **Ask the backend for a code first.** Better in the long run, but the words are enough today. When the backend adds a
  code, only `isMembershipEnded` changes.
- **Take the person to another of their organizations without signing out.** Rejected: the backend refuses the refresh
  token, so there is no session to move. Signing in opens their oldest other organization, or a new, empty one.
- **Keep the reason in a cookie, so that it can be shown again.** Rejected: one more cookie, for a sentence the person
  has read by then.

## Consequences

- If the backend changes its words, the person reads "Your session expired" again, as before. A unit test
  holds the words, and the stack suite checks them against the real backend every night.
- The first refusal ends the session. "Try again" on that page then says "Your session expired", and the sign-in form
  gives no reason a second time.
- An open page says nothing until it asks the server for something.
- Anyone can open `/login?membershipEnded=1` and see the sentence. It is fixed text and changes nothing.

## References

- `src/lib/auth-refresh.ts`, `src/app/api/proxy/[...path]/route.ts`, `src/app/api/auth/revive/route.ts`
- `src/services/api/handleApiError.ts`, `src/features/auth/components/LoginForm.tsx`
- `cypress/e2e/stack/members-and-owners.cy.ts`
