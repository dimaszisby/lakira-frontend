# ADR-0083 — A list keeps its height until the answer is in

- **Status:** Accepted
- **Date:** 2026-12-27
- **Related:** [ADR-0081](./adr-0081-a-form-keeps-the-focus-while-it-saves.md), on what a card does
  while it is tried again
- **Origin:** issue #395, under two days and so without a kit

---

## Context

When a list could not be loaded, or a search found nothing, a message stands in its place. On "Try
again", or on another search, two or three grey rows replace the message until the answer is in. They
are shorter, so a page that was scrolled to its end got shorter and the browser moved it: from 421 to
183 px and back, on a category's page in a 320 x 568 window.

The grey rows are short on purpose. On a first load nobody knows how long the list will be, so they are
no taller than a list of one, and the page cannot get shorter when the list arrives (#375).

So one placeholder has two jobs. On a first load it must be short. After something was shown, it must
be as tall as that.

## Decision

**What a list shows sits in a box, `KeepHeight`, that stays as tall as what it last showed until the
next answer is in.** On a first load there is nothing to keep, and the grey rows are as short as
before.

- The box measures itself while it shows an answer, with a `ResizeObserver`, so its height is known
  before the grey rows come. A turned phone or a longer list is measured again.
- It covers everything a list can show: the rows, the message for none, the one for a search that found
  nothing, and the error. The page buttons stay outside, so they do not move either.
- All four lists use it: Metrics, Categories, a category's metrics and the Logs tab.

## Options considered

- **Taller grey rows.** Rejected: the page would get shorter again when a short list arrives, which is
  what #375 fixed.
- **Leave the old message up, dimmed, while the next answer loads,** as the rows of a page do.
  Rejected: "Nothing matches" would stand under a search that has not been answered yet (#343).
- **Give the messages and the grey rows one fixed height.** Rejected: a message is as tall as its text
  is on that screen, and a fixed height is wrong on one of them.
- **Measure when the button is pressed.** Rejected: a search has no press, and each list would have to
  remember to do it.

## Consequences

- While an answer is on its way, there can be empty space under the grey rows. In scroll mode, where
  another search or sort replaces a full list, that is the height of the list.
- An answer that is shorter than what was there still makes the page shorter, once, when it arrives.
- A new list wraps what it shows in `KeepHeight`, and is added to `list-keeps-its-place.cy.ts`. No test
  notices a list that does neither.
- The height is not measured again while grey rows show, so a phone that is turned at that moment keeps
  the old one until the answer is in. On Metrics and Categories, a window that crosses 1024 px at that
  moment keeps none, because the page is then drawn anew.

## References

- `src/components/ui/KeepHeight.tsx`, with its test
- `cypress/e2e/stack/list-keeps-its-place.cy.ts`, for the place of the page, and
  `cypress/e2e/stack/list-loading-height.cy.ts`, for the first load: jsdom has no layout
