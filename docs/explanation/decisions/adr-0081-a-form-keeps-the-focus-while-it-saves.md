# ADR-0081 — A form keeps the focus while it saves

- **Status:** Accepted
- **Date:** 2026-12-27
- **Related:** [ADR-0078](./adr-0078-a-button-that-may-hold-the-focus-is-not-disabled.md), which left
  the forms open
- **Origin:** issue #385, under two days and so without a kit

---

## Context

Every form switched off its button and all its fields with `disabled` while it saved. A browser takes
the focus off a control that becomes `disabled`, so a keyboard or screen-reader user was at the start
of the document as soon as they saved, and stayed there when saving failed (WCAG 2.4.3). It happened
in all 11 forms, wherever Enter was pressed.

It also happened to "Delete" in the dialogs, "Send a new link", "Sign out" and "Switch", and to the
"Try again" of a card. That one was worse: TanStack Query clears the error of a query without data as
soon as it is asked again, so the button was gone at once, even when the second try failed too.

ADR-0078 says how a button stops working without losing the focus. It left open where the focus goes
next in a form.

## Decision

**While a form saves, the button that was pressed is `loading` and the fields stay open. When saving
fails, the focus is where it was.**

- That is the button, or the field in which Enter was pressed. "Change password" and "End session"
  still move it to the current password, which is the field that is wrong (#355).
- A button that was not pressed, such as "Delete" while the form saves, is `disabled`: it does not
  have the focus.

**When saving replaces the form with a message, the message's title gets the focus.** "Forgot
password" and "Choose a new password" do this. An invitation leaves its form in place, so "Invitation
sent" is a status message instead.

**A card's "Try again" stays until there is an answer.** `LoadError` shows it. It keeps the focus when
the second try fails, and hands it to the page's `main` when the content has come.

The owner chose the first two.

## Options considered

- **Move the focus to the message after a failure.** Rejected: the message is read out anyway, and the
  user would have to find the way back to what they were doing.
- **Move it to the first field.** Rejected: most refusals are not about that field.
- **Make the fields `readonly` while the form saves.** It keeps the focus and stops a late change.
  Rejected: only text fields can be `readonly`. The date, colour, category and choice fields are
  buttons, so half of a form would be locked and half not.

## Consequences

- A change made while the form saves is kept if saving fails. If it works, the form closes or empties
  with what was sent, and the late change is lost. A save normally takes less than a second.
- A second press sends nothing, because `Button`'s `loading` also stops Enter in a field. A form whose
  button is not `Button` would have to do that itself.
- A list or a page that fails shows `ErrorPanel`, which still goes away on "Try again" and hands the
  focus to `main` at once.

## References

- `src/features/__tests__/saving-forms.int.test.tsx`, for one request and the late change, in every
  form
- `cypress/e2e/public/form-focus.cy.ts` and `cypress/e2e/stack/form-focus.cy.ts`, for the focus: jsdom
  does not lose it
- `src/components/ui/LoadError.tsx`, with its test
