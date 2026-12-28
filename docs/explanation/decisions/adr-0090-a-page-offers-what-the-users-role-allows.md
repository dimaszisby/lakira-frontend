# ADR-0090: A page offers what the user's role allows, and the backend decides

- **Status:** Accepted
- **Date:** 2026-12-28
- **Related:** [ADR-0020](adr-0020-changing-organization-reloads-the-document.md), on switching organization
- **Issue:** [#424](https://github.com/dimaszisby/lakira-frontend/issues/424)

## Context

Until now nothing in the app depended on the user's role. The Organization page showed the invite form to
everyone, and a member who sent it was refused. The list of waiting invites is the first data that the backend
refuses to a member, with a 403, and #424 asks that the app does not even request it for one. Changing roles and
removing people come next, and only an owner may do those.

The access token names the open organization, but not the user's role in it.

## Decision

**A page leaves out what the user's role does not allow, and does not ask for its data. The backend checks every
request, and its answer is the one that counts.**

- **The role comes from `GET /organizations`:** the `role` of the organization with `isCurrent`, if that is
  the one the page was opened with. The Organization page loads that list anyway.
- **What a role may do is a function in `src/features/organizations/roles.ts`,** such as `canManageInvites`. A
  component does not compare roles itself.
- **The page decides, not the card.** `OrganizationPageClient` leaves the card out, so its request is never sent.
- **While the role is not known, nothing that depends on it is offered.** That is so while the list loads, when
  another tab has opened another organization, and when the list fails. "Try again" is on the same page then.
- **What comes only once the role is known stands under the rest of the page,** so nothing moves when it arrives.

## Options considered

- **Show everything, and tell the user when the backend refuses.** Rejected: it offers a member what never works, and
  sends a request that is known to fail each time the page opens.
- **Ask the backend for the role on the server, before the page is drawn.** Rejected for now: the invite form would
  be there from the start, but every visit would wait for one more request. Nothing moves without it.
- **Put the role in the access token.** Rejected: it would be the backend's change, and the token would keep the old
  role for up to 15 minutes after a change. The backend reads the role anew on every request.

## Consequences

- This is not a security boundary. Someone who changes the app in their own browser sees a form that the backend
  refuses.
- The role on the page can be out of date, when someone else has just changed it. The backend then refuses the
  request, and the page says so. #426 adds that the page asks for the role again.
- An owner or admin sees the invite form a moment later than before, because it waits for the list of organizations.

## References

- `src/app/(app)/organization/_components/OrganizationPageClient.tsx`, `src/features/organizations/roles.ts`
