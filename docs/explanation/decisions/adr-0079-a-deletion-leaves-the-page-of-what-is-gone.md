# ADR-0079 — A deletion leaves the page of what is gone

- **Status:** Accepted
- **Date:** 2026-12-26
- **Related:** [ADR-0032](./adr-0032-a-dialog-that-is-the-page-titles-it-with-an-h1.md), on dialogs
  that have an address of their own
- **Origin:** issue #388, under two days and so without a kit

---

## Context

A dialog that edits a record has an address of its own and opens over the page it was called from.
Closing it goes back one page, which restores that page as it was, so it also has to be asked for
again. Each dialog had its own copy of those lines, and the category's had none: its page kept the
old name after a rename (#388).

The same way out was used after a deletion. From a list that is right. From the record's own page,
"back" is the page of what is gone: a deleted category's page stayed open, and a deleted metric's
said "Page not found" (#391).

The dialog cannot tell from its own address which page is under it. A metric's opens over the metrics
list, over the metric's page and each of its tabs, and over its category's page.

## Decision

**After a deletion the app goes back first. If the page there is the deleted record's own, or one of
its tabs, the list takes its place.** Anywhere else, the user stays on the page they came from.

- `useDialogRoute` (`src/hooks/useDialogRoute.ts`) has both ways out, `close` and `leaveDeleted`, and
  every dialog with an address of its own uses it.
- `MetricForm` and `MetricCategoryForm` take an optional `onDeleted`, called instead of `onClose`.
- The list replaces the page and is not added after it, so the browser's Back does not lead to the
  deleted record either.
- The categories list comes back with the search, sort and page the user left it with, which the
  category's page keeps in its address, as "Back to categories" does.

## Options considered

- **Go to the list from the dialog, without going back.** Rejected: the deleted record's page stays
  one press of Back away, and a deletion from a filtered list or from a category's page would lose
  the user's place.
- **Go back two pages.** Rejected: what is there depends on how the user came, and can be another
  site.
- **Send every address of a record that does not exist to the list.** Rejected: a wrong or old link
  should say "Page not found".
- **Have each route file tell its dialog what is under it, as ADR-0032 does for the title.**
  Rejected: the lists' intercepts re-export the route itself, and one more route file could forget
  it. The address is right by itself.

## Consequences

- The deleted record's page can be seen for a moment while the list loads.
- The focus is on nothing after a deletion, as it already was after one from a list.
- A new dialog that deletes a record passes `onDeleted`. One that does not goes back, as before.
- A dialog that was opened by its address has no page of the app under it. Going back then leaves
  the app, which this does not change (#392).

## References

- `src/hooks/__tests__/useDialogRoute.test.ts`
- `cypress/e2e/stack/category-metrics.cy.ts` and `cypress/e2e/stack/edit-metric.cy.ts`, which delete
  from each place
- `docs/internal/incidents/fix-metric-detail-cache-stale-20251130.md`, the first time a page was not
  asked for again
