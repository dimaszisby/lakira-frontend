# ADR-0077 — Only the request layer sends a failed request again

- **Status:** Accepted
- **Date:** 2026-12-26
- **Related:** [ADR-0076](./adr-0076-a-page-of-a-list-starts-where-the-page-before-it-ends.md), whose
  last consequence this replaces; kit `profile-load-errors`, D-01, whose retry rule this removes
- **Origin:** issue #359, under two days and so without a kit

---

## Context

Two layers sent a failed request again, one inside the other. `axios-retry` in
`src/services/api/api.ts` sent each request up to 4 times, and TanStack Query repeated all of that 3
or 4 times. Eight queries had a rule of their own, written in three ways, and the others had the
library's default.

Measured on a production build in Chrome, with the list's request answered by the test:

| The answer                                       | Requests | Until the page said so |
| ------------------------------------------------ | -------- | ---------------------- |
| 503, on the metrics, the chart and the dashboard | 12       | 7.9 s                  |
| 503, on the categories and the logs              | 16       | 13.7 s                 |
| 400, on the categories                           | 4        | 7.1 s                  |
| 429 with `Retry-After: 3`, on the metrics        | 12       | 33.2 s                 |

A backend in trouble got the most requests just then. The last row is the worst: `axios-retry` waits
as long as `Retry-After` says, which is the time left in the backend's window, and the general one is
15 minutes. The page said "loading" for all of it. The dashboard's first load, which this server
makes, uses the same client and waits in the same way.

## Decision

The request layer sends a failed request again, and nothing else does.

- It tries three more times, over 1.4 to 1.7 seconds, when no answer came or the answer was a 5xx.
- A 4xx is an answer and is never sent again. That includes a 429.
- It does not wait as long as `Retry-After` says. The user sees the refusal and decides.
- A request that saves is sent again only when it carries an `Idempotency-Key`, as before.
- TanStack Query's own retries are off for every query, in `src/app/providers.tsx`. A lint rule
  refuses a query with a `retry` of its own; `retry: false` is allowed.

## Options considered

- **TanStack Query as the only layer.** Rejected: it would cover only queries. The requests this
  server makes for a page, and the ones that save with an idempotency key, would lose their tries or
  need a second layer again.
- **Both layers, with fewer tries each.** Rejected: they still multiply, and a new hook can bring the
  old numbers back without anyone noticing.
- **Wait out a short `Retry-After`,** of a second or two. Rejected: the shortest window is a minute, so
  it would seldom apply, and it is one more rule to know.
- **Try for longer,** up to about 7 seconds. Rejected: a backend that restarts would more often go
  unnoticed, but every other failure would again keep the user waiting. "Try again" is one press.

## Consequences

- With the same answers, the page now says so after 1.6 to 1.7 seconds and 4 requests for a 503, and
  at once after 1 request for a 400 or a 429.
- A backend that is away for longer than about two seconds is no longer waited out. The user sees the
  error and "Try again".
- The pages on the way to a far page of a list are each tried again by the request layer. ADR-0076
  says that only the open page is, which was so until now.
- A test that answers with a 5xx still waits about 1.5 seconds for the error. A 4xx shows at once.

## References

- `src/services/api/api.ts` and `src/services/api/__tests__/api-retry.test.ts`
- `src/app/providers.tsx`; `src/__tests__/eslint-query-retry.test.ts`
- `cypress/e2e/stack/load-errors.cy.ts`, against the real backend
