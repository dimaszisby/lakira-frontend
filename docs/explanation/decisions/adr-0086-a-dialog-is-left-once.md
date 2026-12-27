# ADR-0086: A dialog is left once

- **Status:** Accepted
- **Date:** 2026-12-27
- **Issue:** [#413](https://github.com/dimaszisby/lakira-frontend/issues/413)

## Context

A form in a dialog waits for the backend and then leaves the dialog, through `useDialogRoute`: it goes
back one page. On a slow network the user can leave first, with Back, the dialog's button, Escape or a
click beside it. When the answer came, the app went back once more, to the page before the list, or
closed the same dialog that the user had opened again. All seven ways to change something did this: saving
a metric, a category, a log or settings, and deleting the first three.

## Decision

**A dialog is left once. An answer that comes after that updates the page the user is on, and moves
nobody.**

- A dialog has been left when it was closed, when it is off the screen, or when the bar shows another
  address. With Back, the bar changes before the page does.
- `close` then only asks for the page again, so that it shows what was saved.
- `leaveDeleted` does the same, with the one exception of
  [ADR-0079](adr-0079-a-deletion-leaves-the-page-of-what-is-gone.md): when the page is that of the deleted
  record, the list takes its place. It no longer goes back first if the user already has.
- The list does not take that place while something the user has pressed is loading. Next would drop it for
  the list, and it leads away from that page too ([ADR-0085](adr-0085-a-list-search-follows-the-address.md)).
- A dialog that Forward brings back is open again. It can be the same one, still on the screen, when the
  page under it had not loaded yet.
- On a page that needs no session nothing is asked for. That is the sign-in page, when the user signed in
  on the way to the dialog (#410). Asked for again, it sends them to the dialog once more.

`useDialogRoute` holds these rules, and the forms know nothing of them.

## Options considered

- **Keep the dialog open until the answer comes.** Rejected: nothing can stop Back, and a slow network
  would hold the user there.
- **Cancel the save when the user leaves.** Rejected: the backend may have done it already, and the user
  would think that it did not.
- **A check in each form.** Rejected: it would be needed in seven places, and a new form could forget it.
- **Compare the address only.** Rejected: when the same dialog is open again, the address is the same, and
  the old answer would close the new dialog.

## Consequences

- A save that is refused after the user has left is not told to them (#420).
- The page is asked for again under any dialog that is open by then. An edit form gets its record again and
  starts over, so text typed in it is lost (#421). Before, the answer closed that dialog, and the text went
  with it.
- After a deletion, someone who pressed a link on the deleted record's page and then goes back to it finds
  "Page not found".
- Closing a dialog asks for the page again at once. If that page is of a record whose deletion the backend
  has done and not answered yet, it says "Page not found" until the answer comes, and then the list takes
  its place. This was so before.
- When the dialog of a deleted record was opened again before the answer, it stays open. The page under it
  gives way to the list once the user leaves it. A dialog reached by signing in is the exception: with no
  page of the app behind it, it gives way to the list at once.
- A user who goes back to the sign-in page during a save stays on it. Before, the answer led them to the
  dialog's page.
- ADR-0084 names #413 as open. It is fixed with this decision.

## References

- `src/hooks/useDialogRoute.ts`, with its tests
- `src/features/__tests__/leave-while-saving.int.test.tsx`, for all seven ways
- `cypress/e2e/stack/leave-while-saving.cy.ts`, for what only a browser has: the page before the list
- [ADR-0082](adr-0082-a-dialog-opened-by-its-address-closes-to-its-page.md), on where a dialog leads
