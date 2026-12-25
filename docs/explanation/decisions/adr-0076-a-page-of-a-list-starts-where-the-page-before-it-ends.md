# ADR-0076 — A page of a list starts where the page before it ends

- **Status:** Accepted
- **Date:** 2026-12-25
- **Related:** [ADR-0005](./adr-0005-pagination-contract-and-accessibility-guardrails.md), whose page
  buttons stand; [ADR-0015](./adr-0015-cache-keys-are-organization-scoped.md), whose keys this relies on
- **Origin:** issue #358, under two days and so without a kit

---

## Context

The backend pages by cursor: it can be asked for the rows after a row, and not for page 4. The lists
show numbered buttons all the same, since the total is known.

Each list kept its own map of where every page starts, filled in as pages were shown. The map was
wrong whenever a page was asked for before the one before it had loaded, and then the backend was
asked without a cursor, or with another page's:

- "Next" pressed twice quickly showed page 2's rows under "Page 3", and hid the last page.
- "4" pressed on page 1 showed page 1's rows under "Page 4".
- The logs list, reloaded on page 3, did the same. The other lists ignored the address's page.

## Decision

A page starts where the page before it ends, and nothing else says where. The query of a page takes
its cursor from the page before it in the query cache. When that page is not there, or a change has
invalidated it, the pages up to it are loaded first, in order, and stay in the cache.

One hook does this for every list, `useCursorPageQuery`. A list never keeps a cursor.

Three rules follow from it:

- The page shown starts at the address's page and follows the address. A reload, a link and the Back
  button therefore open the page they name.
- An empty page after page 1 is gone, or never was. The list goes to the last page there is.
- While a page loads, the rows still on screen belong to another one, so they are dimmed.

## Options considered

- **Keep the map, and fill it from settled pages only,** with "Next" waiting for each page. Rejected:
  it repairs the quick "Next" and leaves the numbers and the address wrong.
- **Buttons for nearby pages only,** or **"Previous" and "Next" only.** Either bounds the cost of a
  press. The owner chose to keep every number (2026-12-25).
- **Skip ahead in steps of 100 rows,** the most the backend answers. Fewer requests for a far jump,
  at most half for the logs' 50 a page. Rejected for now: the rows on the way would not be pages, so
  they could not be kept for when the user opens them, and it would be a second way to find a page.
- **Ask the backend for direct access to a page.** The only one that makes a far jump cheap. It is
  the backend's decision, and it moved to cursors on purpose.

## Consequences

- A jump costs one request for each page on the way that is not in the cache. From page 1 to page 8,
  a year of daily logs, that is 7. The backend allows a user 50 requests per 15 minutes by default
  (`RATE_LIMIT_USER_MAX`). If far jumps come close to that, take one of the options above.
- A change invalidates every page of the list, so the open page is loaded with all those before it.
  On page 5 that is 5 requests, where it was 1. In return no row is skipped or shown twice.
- The pages on the way are not retried by themselves. The open page's query is, and starts again
  from the first page that is missing, so a failing list is asked no more often than before.

## References

- `src/lib/cursor/useCursorPageQuery.ts`, `src/lib/cursor/useCursorPager.ts` and their tests
- `src/app/(app)/__tests__/list-pages.int.test.tsx`; `cypress/e2e/stack/list-pages.cy.ts`, against
  the real backend
