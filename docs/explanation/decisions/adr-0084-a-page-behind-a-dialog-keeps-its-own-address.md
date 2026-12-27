# ADR-0084 — A page behind a dialog keeps its own address

- **Status:** Accepted
- **Date:** 2026-12-27
- **Related:** [ADR-0082](./adr-0082-a-dialog-opened-by-its-address-closes-to-its-page.md), on how a
  dialog with an address closes, and
  [ADR-0013](./adr-0013-visualization-url-driven-state-source.md), on the chart's period in the address
- **Origin:** issue #409, under two days and so without a kit

---

## Context

A list keeps its search, sort and page in its address, and the chart of a metric keeps its period
there. Many dialogs have an address of their own, and the page stays on screen behind them.

Next gives every component on screen the address in the bar. So the page behind a dialog was given the
dialog's, which has no search, no sort and no period:

- **All four lists** showed their default sort and first page behind the dialog, and asked the backend
  for them. A list with a search also saw that its search field and the address differed, and put its
  own address back. A reload then closed the dialog, a copied link did not open it, and Forward did
  not lead to it.
- **The chart** went from 90 days to 30, and asked for them.

## Decision

**A page reads and writes only its own address.** While the browser is at another path, the page is
behind a dialog. It keeps what it last read, and writes nothing.

- `usePageSearchParams(page)` takes the page's path and gives the query of that address: the current
  one while the browser is there, and the last one while it is not.
- `useRouteSync` writes nothing while the address it would write has another path than the browser's.
  A list searches a moment after the last key. If a dialog has opened by then, it searches when the
  dialog closes.

## Options considered

- **Only stop the write.** Rejected: the list would still lose its sort and its page behind the dialog,
  and ask the backend for rows that nobody wanted.
- **Remember the path that the page started at,** so that no path has to be passed. Rejected: a page
  that first appears behind a dialog would remember the dialog's path, and never follow its own.
- **Keep the search, sort and page in the component, and only copy them to the address.** Rejected:
  Back and Forward change the address, and the two would have to be kept equal in both directions.
- **Give the dialogs the query of the page they open over.** Rejected: the address of a dialog would
  depend on where it was opened, and each new dialog could forget it.

## Consequences

- A page that a dialog can open over, and that keeps something in its address, uses
  `usePageSearchParams` and not `useSearchParams`. No test notices one that does not.
- The dashboard still uses `useSearchParams`: no dialog opens over it. One that does would need the
  change.
- ADR-0082 says that a list with a search puts its own address back under a dialog. It no longer does.
  A dialog still remembers the address it opened at: when the user presses Back during a save, the
  answer comes with the address of the page behind it in the bar. The app then goes back once more,
  which is a bug of its own (#413).
- A page that first appears behind a dialog has no address of its own yet, and gets `null`. The lists
  then use what the server read, and the chart its default period until the dialog closes.
- The tabs of a metric's page go by the path, and not by the query. None of them is marked while
  "Edit Metric" is open (#415).
- While a dialog is still loading, the address is the list's, and a search that is written then keeps
  the dialog from opening (#414).

## References

- `src/hooks/usePageSearchParams.ts` and `src/hooks/useRouteSync.ts`, with their tests
- `src/app/(app)/__tests__/list-behind-a-dialog.int.test.tsx`, for the four lists
- `cypress/e2e/stack/dialog-over-a-list.cy.ts`, for what the real router does
