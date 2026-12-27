# ADR-0085: A list's search follows the address, and waits for a press

- **Status:** Accepted
- **Date:** 2026-12-27
- **Issues:** [#416](https://github.com/dimaszisby/lakira-frontend/issues/416), [#414](https://github.com/dimaszisby/lakira-frontend/issues/414)

## Context

A list keeps its search in its address. Its search field kept the text as well, and a third of a second
after the last key the list wrote the text to the address. It did so whenever the two differed, and
each of the four lists had its own copy of this code. Two things went wrong:

- **The address changed, and the text did not.** The menu's link to a searched list leads to the list
  without a search. The list put the search back, and only the sort was lost (#416).
- **Something else was loading.** Next drops a navigation that is on its way when another one starts.
  When the user typed a search and pressed "Create" at once, the search dropped the dialog (#414). It
  dropped a row and a sort in the same way.

## Decision

**The field shows the address's search, except for text that is typed and not searched yet.** When
Back, Forward or a link leads to another search, the field takes it over and writes nothing. A link to
the list that is open also empties what is not searched yet: it opens the list afresh.

**A search does not end what the user pressed.** While a link, a button or a row is loading, the search
waits, and it is done after that if the list is still there. Under a dialog it waits until the dialog
closes, as in [ADR-0084](adr-0084-a-page-behind-a-dialog-keeps-its-own-address.md). A search that was
typed before Back is not written over the address that Back leads to.

- `useListSearch` holds these rules, and all four lists use it.
- `src/lib/navigation-on-its-way.ts` knows whether a navigation is loading. Next reports the start of
  each one to `onRouterTransitionStart`, which `src/instrumentation-client.ts` exports. It has arrived
  once the address in the bar is another one.
- Back is the exception: the bar changes first, and the page loads after that. So the search and
  `useRouteSync` look at the bar before they write, and not only at what the page was given.

## Options considered

- **Search as soon as the field loses the focus,** so that the press comes second and wins. Rejected:
  the rows can change between the press and the release of the button, and the press is then lost in
  another way.
- **Mark the lists' own buttons as loading, with `useTransition`.** Rejected: it does not see the links of
  the menu and the tabs, and each new button could forget it.
- **Write the address with `history.replaceState`.** Rejected: Next treats that as a navigation too, and
  drops the one that is on its way.
- **Give the field a new `key` for each search,** so that it starts again. Rejected: it would also start
  again when its own search arrives, and lose the focus and what was typed since.

## Consequences

- A list with a search uses `useListSearch`. No test notices one that does not.
- ADR-0084 names #414 as open. It is fixed with this decision.
- A sort or a page that the user presses still replaces a dialog that is loading. The last press wins.
- While Back loads another page, a sort, a page or a filter that is pressed on the old one does nothing.
- Text that is typed while something loads is newer than the press. After Back to another search of the
  same list, it can still replace that search. After a link to the list, it is kept and searched if the
  list had no search, and dropped if it had one.
- If a navigation were redirected to the address that it started from, a search would wait until the
  next navigation. No redirect in the app does that.
- All four lists now wait 350 ms and leave out the spaces around a search. A category's metrics waited
  300 ms, and Metrics kept the spaces.

## References

- `src/hooks/useListSearch.ts` and `src/lib/navigation-on-its-way.ts`, with their tests
- `src/app/(app)/__tests__/list-search.int.test.tsx`, for the four lists
- `cypress/e2e/stack/list-search.cy.ts`, for what the real router reports and drops
