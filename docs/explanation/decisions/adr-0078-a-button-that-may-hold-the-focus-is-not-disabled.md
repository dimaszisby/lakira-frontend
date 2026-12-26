# ADR-0078 — A button that may hold the focus is not disabled

- **Status:** Accepted
- **Date:** 2026-12-26
- **Related:** [ADR-0005](./adr-0005-pagination-contract-and-accessibility-guardrails.md), whose
  "disabled navigation guards" this changes
- **Origin:** issue #360, under two days and so without a kit

---

## Context

A browser takes the focus off a button that becomes `disabled`. The lists did that to the button that
had just been pressed: "Load more" while it loaded, "Next" and "Previous" on reaching the last and
the first page, and the number of the page that opened. A keyboard or screen-reader user was then at
the start of the document (WCAG 2.4.3).

It happened on every list, at every width, and on "Refresh profile". jsdom keeps the focus on a
disabled button, so no Jest test could see it.

"Load more" has a second question: where the focus goes when the rows have come. The new rows are
above the button, and after the last ones the button is gone.

## Decision

**A button that stops working while someone may be on it gets `aria-disabled`, not `disabled`.**

- `Button`'s `loading` and the pager's buttons do this. They ignore a click, Enter and Space, and a
  loading submit button does not submit its form.
- `disabled` stays for a button that is off before anyone can press it, such as "Save" on a form that
  is not valid yet.
- Such a button is dimmed by its colours, not by `opacity`. `opacity` fades the focus ring too: to
  1.7:1 in the light theme and 2.6:1 on a dark surface, where 3:1 is the least.

**"Load more" keeps the focus while it loads and when that fails. Then the focus goes to the first
new row, every time.** `LoadMore` does it for every list, and only if the focus is still on the
button. The owner chose this.

## Options considered

- **Keep `disabled`, and put the focus back afterwards.** Rejected: a screen reader has announced the
  loss by then, and each caller has to remember to do it.
- **Put the focus on the list, or on the page's `main`.** Rejected: the user keeps a place, but not
  their own.
- **Leave the focus on "Load more" as long as it is there.** Rejected: the new rows are then behind
  the user, about 40 presses of Shift and Tab for 20 rows, and the last load needs another rule.
- **Take the current page's number out of the tab order.** Rejected: it is the button that was just
  pressed, so it is where the focus is.

## Consequences

- Tab now stops on a dimmed "Previous" or "Next" and on the current page's number: at most two more
  stops in each pager, or three when there is only one page.
- To load more twice, a keyboard user goes through the new rows first.
- A test for such a button checks `aria-disabled`, not `toBeDisabled()`. That the focus stays is
  checked in a browser.
- Buttons that are still `disabled` while they are busy, such as "Save" in the forms, are not changed
  here. Each needs its own answer for where the focus goes next (#385).

## References

- `src/components/ui/Button.tsx`, `Pagination.tsx` and `LoadMore.tsx`, with their tests
- `src/styles/tokens/components/button.recipe.css` and `pager.recipe.css`
- `cypress/e2e/stack/list-pages.cy.ts` and `load-errors.cy.ts`, in a browser
