# ADR-0082 — A dialog opened by its address closes to its page

- **Status:** Accepted
- **Date:** 2026-12-27
- **Related:** [ADR-0079](./adr-0079-a-deletion-leaves-the-page-of-what-is-gone.md), on where a
  deletion leads, and [ADR-0032](./adr-0032-a-dialog-that-is-the-page-titles-it-with-an-h1.md), on
  dialogs that are the whole page
- **Origin:** issue #392, under two days and so without a kit

---

## Context

A dialog with an address of its own closed by going back one page. That is right over the page it was
opened from. Opened by its address, from a bookmark or a link, it has no page of the app behind it,
and going back left the app: to another site, or to a new tab's page. All nine kinds of dialog did
it, whether the user closed them, saved or deleted.

Two more cases had the same cause:

- **After signing in on the way to a dialog,** the page behind it was the sign-in page, which sent the
  user to the dialog again. It could not be closed.
- **With the address typed over the record's own page,** a deletion went back to a page that said
  "Page not found". ADR-0079 waits for the browser to arrive there, which it cannot do when that page
  is loaded anew.

## Decision

**A dialog goes back only if the app itself moved to it from a signed-in page. Otherwise the page it
belongs to takes its place.**

- `isOpenedFromApp` (`src/lib/dialog-origin.ts`) asks the browser's Navigation API what is before the
  dialog: an entry of the same document, at an address that needs a session. This is still true after
  a reload.
- `dialogPage` (`src/lib/routes.ts`) finds the page from the dialog's address: the list for a new
  record, and the record's page for an edit. After a deletion of that very record it is the list.
- The page replaces the dialog in the history, so Back leads to what was there before.
- `useDialogRoute` applies this to every dialog. While the page is fetched, its `isLeaving` is true and
  the dialog shows grey rows instead of its form, which could otherwise be sent a second time.

**A browser without the Navigation API** (before Chrome 102, Safari 26.2 and Firefox 147) compares the
address the document was loaded at with the dialog's.

## Options considered

- **Always open the dialog's page, and never go back.** Rejected: the user would lose the search, the
  sort and the scroll position of the list they came from.
- **Ask how many entries the history has.** Rejected: `history.length` counts other sites too.
- **Let the route say that the dialog was opened directly, as it does for the title.** Rejected: that
  route is also what a reload shows, and what the dashboard's "Create Metric" opens. Both have a page
  of the app behind them.
- **Have each dialog name its page.** Rejected: a new one could forget it, and the address says it.
- **Load the page as a new document.** Rejected: it is slower, and the screen goes blank.

## Consequences

- The address is read when the dialog opens. A list behind it that has a search puts its own address
  back in the bar (#409).
- A new dialog renders a placeholder while `isLeaving`. If its address does not end in the way the
  others do, `dialogPage` needs a rule for it, and a test that reads the route folders fails without
  one.
- An address typed over another page of the app closes to the dialog's page, and not to that one.
- In a browser without the Navigation API, a dialog that was reloaded closes to its page and not to
  the list it was opened over, and one that was opened by signing in still cannot be closed.
- The sign-in page itself stays in the history (#410).

## References

- `src/hooks/__tests__/useDialogRoute.test.ts`, `src/lib/__tests__/dialog-origin.test.ts` and
  `src/app/__tests__/parallel-route-interceptors.test.ts`
- `cypress/e2e/stack/dialog-by-address.cy.ts`, for what only a browser knows
- [Navigation API](https://developer.mozilla.org/docs/Web/API/Navigation_API) on MDN
