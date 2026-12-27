# ADR-0087: A refusal is told wherever the user is by then

- **Status:** Accepted
- **Date:** 2026-12-27
- **Issues:** [#420](https://github.com/dimaszisby/lakira-frontend/issues/420), [#407](https://github.com/dimaszisby/lakira-frontend/issues/407)

## Context

Since [ADR-0086](adr-0086-a-dialog-is-left-once.md), someone who leaves a dialog while it saves stays where
that led them. When the save was then refused, nobody told them: the form keeps the error and shows it in the
dialog, which is gone. They could believe that the change was made. All seven ways to change something in a
dialog did this.

The app has one place for messages outside a page, react-hot-toast's container at the root. A message there
had two faults of its own:

- An open dialog makes everything outside it `inert`. A screen reader is not given a message there, which is
  why it never read "Logout failed" (#407). A user who has opened another dialog by then would miss a refusal
  in the same way.
- An error was gone after four seconds.

## Decision

**A refusal that comes after the user has left the dialog is told in a message at the top of the page they
are on. It stays until they close it.**

- `useDialogRoute` gives the dialog `tellRefusal`, and the form calls it as `onRefused`. It raises a message
  only when the dialog has been left, by the rule of ADR-0086. A dialog that is still open shows the refusal
  itself.
- The message says what was not done, by name, and the reason that the dialog would have shown. When no answer
  came, or the server failed, it says "may not have been saved": the backend can have done it.
- Every error outside a page is raised by `showError` (`src/lib/show-error.ts`), as an alert.
- `Modal` counts the message container as a part of every dialog, so it is not `inert`, and closing a message
  does not close the dialog.
- When a message is closed, the focus goes back to where it was before
  ([ADR-0078](adr-0078-a-button-that-may-hold-the-focus-is-not-disabled.md)).

## Options considered

- **A message that goes away by itself.** Rejected by the owner: it can be missed, and this one says that work
  was lost.
- **Keep the user in the dialog until the answer comes.** Rejected in ADR-0086.
- **Open the dialog again with the error in it.** Rejected: it would take the user away from what they are
  doing by then.
- **Show the sign-out error in its own dialog.** This would be enough for #407, but not for a dialog that was
  left, and messages would still be lost under any other dialog.

## Consequences

- What the user had typed is gone. The message says what failed, and they do it again.
- The message can outlive its use: someone who saves again successfully still has the old one until they close
  it.
- A full page load drops the messages, such as switching organization or signing out. A session that ends by
  itself does not: the way to the sign-in page and back is no full load, so a message can still be there, with
  the name in it, when the next person signs in at that browser.
- Chrome sends a request once more when its open connection is cut. If the first one had done the change and the
  second one is refused, the message says "was not saved", which is wrong. The app cannot see that.
- `onRefused` is optional, so a new form can forget it. `leave-while-saving.int.test.tsx` checks all seven ways.

## References

- `src/lib/show-error.ts`, `src/components/ui/Toaster.tsx`, `src/services/api/refusalMessage.ts`
- `src/hooks/useDialogRoute.ts`
- `cypress/e2e/stack/refused-after-leaving.cy.ts`
