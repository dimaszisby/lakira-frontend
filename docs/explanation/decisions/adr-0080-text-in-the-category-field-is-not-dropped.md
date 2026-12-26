# ADR-0080 — Text in the Category field is not dropped

- **Status:** Accepted
- **Date:** 2026-12-26
- **Related:** [ADR-0078](./adr-0078-a-button-that-may-hold-the-focus-is-not-disabled.md), on when a
  button may be `disabled`
- **Origin:** issue #401, under two days and so without a kit

---

## Context

The Category field of the metric form is a search and a choice in one. Only choosing a row sets the
category. Text that was typed and not chosen looked like a choice, and the metric was saved without
it: on Enter, which went to the form, and on a click on "Add Metric". Nothing said so (#401).

## Decision

**While the field holds text, Enter chooses the highlighted row and never saves the form.**

- The highlighted row is the category with exactly that name, or else the first match, or else
  "Create". The list puts the most used category first, so without the first rule "Health" could
  choose "Mental Health".
- Until the search has answered, no row is shown and Enter chooses nothing.
- An empty field highlights nothing, and Enter saves the form as in any other field.

**Text that is not chosen stays, and the form does not save until it is chosen or cleared.**

- `CategorySelect` takes an optional `onUnchosenText`. It says, on every change, whether the field
  holds such text.
- Once the user leaves the field, `MetricForm` shows "Choose a category from the list, or clear the
  text." under it and turns "Save" off.
- The form also checks when it is submitted. A screen reader can press "Save" without leaving the
  field, and so can a tap on some phones.

The owner chose both.

## Options considered

- **Enter does nothing on text that is not chosen.** Rejected: nothing is chosen by surprise, but
  nothing says why Enter does nothing.
- **Clear the text when the user leaves the field.** Rejected: the field then shows what is saved,
  but a click on "Add Metric" would still save the metric without the category.
- **Check only when the user leaves the field.** Rejected: a press on "Save" that does not move the
  focus still saved the metric without the category.
- **Choose the highlighted row when the user leaves the field.** Rejected: a user who only passes
  through the field with half a name would get a category they did not ask for.

## Consequences

- To create "Run" beside "Running", the user moves down to "Create" first.
- A click on "Save" that leaves such text behind saves nothing. The message says why.
- A form that uses `CategorySelect` and does not pass `onUnchosenText` drops the text as before.

## References

- `src/features/metric-categories/components/__tests__/CategorySelect.int.test.tsx`, for the Enter key
- `src/features/metrics/components/__tests__/MetricForm.int.test.tsx`, for the text left behind
- `cypress/e2e/stack/category-metrics.cy.ts`, for both on the real app
