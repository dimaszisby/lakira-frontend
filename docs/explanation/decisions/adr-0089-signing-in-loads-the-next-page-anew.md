# ADR-0089: Signing in loads the next page anew, in the form's place

- **Status:** Accepted
- **Date:** 2026-12-28
- **Related:** [ADR-0020](adr-0020-changing-organization-reloads-the-document.md), on switching organization, which
  signing out follows, and [ADR-0082](adr-0082-a-dialog-opened-by-its-address-closes-to-its-page.md), on a dialog
  that was opened by signing in
- **Issues:** [#427](https://github.com/dimaszisby/lakira-frontend/issues/427) and
  [#410](https://github.com/dimaszisby/lakira-frontend/issues/410)

## Context

The sign-in and register forms went on with `router.push`. That had two faults:

- **After a session had ended by itself, signing in led nowhere (#427).** The user presses a link, the server sends
  them to `/login`, and the router stores that this address leads there, for five minutes by default. After signing
  in, the form asked the router for that same address. The router used what it had stored and asked the server for
  nothing, so the form stayed on the screen. Only a reload led on.
- **Back led to the form, for a user who was signed in (#410).** The next page came after the form in the tab's
  history.

## Decision

**After signing in or registering, the browser loads the next page as a new document, and that page takes the form's
place in the history.**

- Both forms call `hardReplace` (`src/lib/hard-navigate.ts`), which is `window.location.replace`, with the address
  that `authRoutes.afterAuth` has checked.
- The form's button stays busy until the new page is there, so that a second press sends nothing.

## Options considered

- **`router.replace`.** Tried on the built app: Back was right, and signing in after a session had ended still led
  nowhere, because the router uses the same stored answer.
- **`router.refresh`, then go on.** Rejected: it depends on which stored answers Next drops, and takes one more
  request.
- **`hardNavigate`, as signing out and switching do.** Rejected: it adds the next page after the form, so Back would
  still lead to it.

## Consequences

- The next page is right whatever the router has stored, and a new store in the browser needs no handling here, as
  ADR-0020 says of a switch.
- It takes about as long as before, measured in Chrome against a local build. Without delays the page's heading is
  there after 0.16 to 0.17 s instead of 0.15 s. On a simulated slow phone connection it shows after 0.45 s instead of
  0.85 s (dashboard) or 1.2 s (metrics), because the server sends the page itself, and the page can be used at the same
  time as before.
- Jest replaces the router and has no history, so only `cypress/e2e/stack/sign-in-leads-on.cy.ts` shows the two
  faults. The form tests check the address and the button.
- The sign-in page is no longer behind a dialog that was opened by signing in, which ADR-0082 and
  [ADR-0086](adr-0086-a-dialog-is-left-once.md) had to allow for. Their rules stay. Such a dialog can now be closed in
  a browser without the Navigation API too, which ADR-0082 left open: the page was loaded at the dialog's own address.
- A new document empties the messages on the screen as well, so `closeAllMessages` in both forms
  ([ADR-0088](adr-0088-a-page-tells-a-refusal-too.md)) now matters only until the next page is there.

## References

- `src/features/auth/components/LoginForm.tsx`, `src/features/auth/components/RegisterForm.tsx`
