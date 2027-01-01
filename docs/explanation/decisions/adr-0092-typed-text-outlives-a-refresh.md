# ADR-0092: Typed text outlives a refresh of the page

- **Status:** Accepted
- **Date:** 2027-01-01
- **Related:** [ADR-0086](adr-0086-a-dialog-is-left-once.md), which left this open: an answer that comes after the user
  has left a dialog asks for the page again, also under the next dialog
- **Issue:** [#421](https://github.com/dimaszisby/lakira-frontend/issues/421)

## Context

The forms that edit a metric, a category, a log and a metric's settings get their record from the server. The page under
an open dialog can be asked for again at any time, and the form is then given its record anew. It is a new object each
time, also when nothing in it has changed.

All four forms called `reset(defaults)` for every new object, so they started over, and what the user had typed was gone
without a message.

Each form sends all its fields when it is saved.

## Decision

**When the record comes again, what the user has changed stays, and every other field takes over the new value.**

- `useFreshDefaults` (`src/hooks/useFreshDefaults.ts`) does this for all four forms, in place of their own effect.
- A record with the same content changes nothing.
- A value that differs from the last record's is the user's. The hook puts those into the new record and resets the form
  to the result, once. Errors stay on the screen.
- If the user and the server have both changed a field, the user's value stays, and saving the form writes it.

## Options considered

- **`reset` with `keepDirtyValues`,** the form library's own option. Tried for #413 and again here. In a form with
  `shouldUnregister`, which the settings form is, it empties every field. The form then counts as invalid and sends
  nothing.
- **Update the defaults, then set each untouched field.** Tried: what the form watches is not told of fields that are not
  on the screen yet, so a goal that the new record brings showed without its alert.
- **Never update a form that is open.** Rejected: an untouched field would keep its old value, and saving another field
  would put that value back on the server.
- **Reset only when the id of the record changes.** Rejected for the same reason.

## Consequences

- The user is not told that the record has changed while they were typing. Untouched fields show the new values.
- A text that the user puts back as it was counts as untouched, and follows the server again.
- `defaults` must name every field of the form, also those without a value: the hook goes by it.
- The router gives the page of another record a new form, so typed text does not move from one record to the next.
- Text that the user leaves behind, with Back or by closing the dialog, is still gone.

## References

- `src/hooks/useFreshDefaults.ts`, with its tests
- `src/features/__tests__/typed-text-stays.int.test.tsx`, for the four dialogs
- `cypress/e2e/stack/typed-text-stays.cy.ts`, for the real router, and for the cursor in the text
