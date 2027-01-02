# ADR-0093 — A response is kept only in TanStack Query

- **Status:** Accepted
- **Date:** 2027-01-02
- **Related:** [ADR-0059](./adr-0059-the-proxy-writes-its-own-forwarded-and-caching-headers.md),
  whose last consequence says that TanStack Query's cache is the app's cache;
  [ADR-0015](./adr-0015-cache-keys-are-organization-scoped.md)
- **Origin:** issue #472, finding S-37 of the 2027-01-02 security audit; under two days and so
  without a kit

---

## Context

`data-visualizations` had a second cache, next to TanStack Query. It kept the last answer of each
analytics request with its `ETag`, to save a download when nothing had changed.

- It belonged to the module. In a browser a module belongs to one tab. The dashboard page also calls
  these functions on the server, where a module belongs to every user of the process.
- It saved nothing. Requests that go through this app's proxy are always answered in full.

## Decision

TanStack Query is the only place that keeps a response.

- The second cache is removed. A function in a feature's `api.ts` asks, and returns the answer.
- On the server, the page makes a `QueryClient` for each request, so nothing outlives it.
- No response is kept in a module-level variable, map or class.

## Options considered

- **Keep the cache, and key it by user and organization.** Rejected: it would still save nothing,
  and it would hold users' data in the server's memory with no end.
- **Keep it in the browser only.** Rejected: TanStack Query already does that work there, and knows
  when the data is out of date.
- **A lint rule against module-level stores.** Rejected: a rule cannot tell a store of responses from
  the ones that are right, such as the refresh results that the server keeps by token.

## Consequences

- The number and the size of the requests stay as they were.
- An `ETag` from the backend has no reader in this app. To save those downloads later, the design has
  to start from who owns the stored copy.
- `src/features/data-visualizations/__tests__/api.test.ts` runs as on the server, and fails when two
  users' answers can meet.

## References

- `src/features/data-visualizations/api.ts`; `src/app/(app)/dashboard/page.tsx`
- `.claude/rules/data-access.md`
