# ADR-0058 — Every form posts

- **Status:** Accepted
- **Date:** 2026-12-08
- **Related:** none superseded
- **Origin:** issue #253, under two days and so without a kit; security audit 2026-11-28, S-04

---

## Context

Every form in the app is a React Hook Form `<form>` whose `onSubmit` runs `handleSubmit`, which
cancels the browser's own submission and calls the API through the proxy. React attaches that
handler when the page hydrates; the `<form>` element itself is in the server-rendered HTML.

Next 16 renders a page for a `POST` of a urlencoded body as it does for a `GET`. It classifies the
request as a possible server action, finds it is not one it supports, and renders the page without
reading the body (`handleAction` in `next/dist/server/app-render/action-handler.js`). The Content
Security Policy allows a form to post to its own origin (`form-action 'self'`).

This record sets which method every form declares.

## Decision

**Every `<form>` carries `method="post"`.** The nine forms in `src/features/` do, and a
`no-restricted-syntax` selector in `eslint.config.mjs` fails lint for a `<form>` without it,
everywhere a component is written: `src/components/ui`, `src/components/layout`, `src/features`
and `src/app`. `src/__tests__/eslint-form-method.test.ts` fails if a later config block drops the
selector.

Nothing else changes. A hydrated form submits through `handleSubmit` exactly as before. Any other
submission posts to the page it is on, and the page answers as for a `GET`, with the body unread.

## Options considered

- **`method="post"` on every form, checked by lint.** Chosen. One static attribute, present in the
  server-rendered HTML whatever the state of the scripts, and a new form cannot leave it out.
- **Render the submit control disabled until hydration.** Rejected. Every form needs a hydration
  flag kept out of the first render to avoid a mismatch; the button reads as disabled on a slow
  page; pressing Enter in a field relies on the rules for implicit submission; and a new form can
  still forget it, since lint cannot see the flag.
- **`method="post"` with an `action` route that refuses the body.** Rejected. A new route handler
  is new surface, and the page already ignores the body.
- **Only the forms with a password or an address on them.** Rejected. A lint rule cannot tell
  which forms are sensitive, and every form added later, the change-password form of #262 among
  them, would need a person to decide.

## Consequences

- A submission the page's scripts did not handle reloads the page empty. The user types their
  input again; nothing is sent to the API.
- The decision rests on Next rendering a page for a urlencoded `POST` without reading it. If a
  Next upgrade starts handling those as server actions, revisit this record.
  `cypress/e2e/public/forms-post.cy.ts` guards that behaviour: it posts to `/login` and fails if
  the answer is not the page, or if it repeats a posted value.
- A component that needs a form submitted by `GET`, a search box for instance, needs a disable
  comment with its reason, and its fields must hold nothing sensitive.

## References

- Issue #253; `docs/internal/audits/security/audit-2026-11-28/remediation-tracker.md`, S-04
- `eslint.config.mjs`, `formMethodSelectors`; `src/__tests__/eslint-form-method.test.ts`
- The nine forms' integration suites, "declares the post method in its markup"
- `cypress/e2e/public/forms-post.cy.ts`
- `.claude/rules/security.md`, `.claude/rules/forms-and-validation.md`, `.claude/rules/code-style.md`
