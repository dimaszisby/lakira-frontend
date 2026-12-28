# ADR-0088: A page tells a refusal too, and a card always in the message

- **Status:** Accepted
- **Date:** 2026-12-28
- **Issue:** [#423](https://github.com/dimaszisby/lakira-frontend/issues/423)

## Context

[ADR-0087](adr-0087-a-refusal-is-told-wherever-the-user-is.md) tells a refusal to someone who has left the
dialog it belongs to. Pages had the same fault: a password, an invitation or a deletion that was refused after
the user had gone to another page was told to nobody. Eleven changes did this, measured in Chrome. One of them,
creating a category in the metric form, is in a dialog that ADR-0087 missed.

Two more faults showed up next to it:

- In the lists of categories and logs, a refused deletion from a card said nothing at all, even to someone who
  was still there. The reason only went to the browser's console.
- The two lists of metrics showed the reason above the list. On a phone, that was off the screen for a card
  further down.

## Decision

**A refused change on a page is told in the message of ADR-0087 once the user has left the page. A refused
deletion from a card is always told there, also while they are on the list.**

- `useTellRefusal` (`src/hooks/useTellRefusal.ts`) gives a form on a page the function to call when it is
  refused. It shows the message only when the form is gone, when the address bar shows another page, or when the
  next page is still loading. A form that is still there shows the refusal itself.
- The category field in the metric form shows it in its list. When the list is closed or about another text by
  then, the message tells it as well.
- A list calls `showError` directly.
- Each message has an id for the thing it is about. Trying again closes the old message.
- Signing in and registering close every message. A session that ends by itself leads to the sign-in page
  without a full load, and a message would follow the next person into the app, with a name or an email address
  in it.

## Options considered

- **Show the refusal above the list, as the metrics lists did.** Rejected by the owner: it is out of sight for
  someone who has scrolled down.
- **One handler for all changes, in the query library.** Rejected: it cannot tell whether the form is still
  there, so it would show every refusal twice or need a list of exceptions.
- **Always the message, for forms too.** Rejected: a wrong password belongs on its field, where a screen reader
  finds it with the field.

## Consequences

- A form on a page must send its change with `mutateAsync`. What is passed to `mutate` does not run once the
  form is gone.
- Nothing forces a new form to call the hook. `leave-a-page-while-saving.int.test.tsx` checks the eleven that
  use it or `showError` now.
- Until someone signs in, a message can still be read on the sign-in page, by the user it is for and by anyone
  else at that browser.
- A change that did succeed after the user has left is not told, as with dialogs.
- The signed-out pages, the page to accept an invitation and the test-data buttons, which production does not
  show, are left as they are.

## References

- `src/hooks/useTellRefusal.ts`, `src/lib/show-error.ts`, `src/services/api/refusalMessage.ts`
- `src/features/__tests__/leave-a-page-while-saving.int.test.tsx`
- `cypress/e2e/stack/refused-on-a-page.cy.ts`
