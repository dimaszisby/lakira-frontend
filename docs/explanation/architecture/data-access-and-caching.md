# Data access and caching

Every request takes the same path, and the cache is keyed so that invalidation can be reasoned
about. Both of those are load-bearing: three of the four logged incidents are failures of one or the
other.

## The path

```mermaid
sequenceDiagram
    participant C as Component
    participant H as Query hook
    participant A as feature/api.ts
    participant X as axios
    participant P as /api/proxy
    participant B as Backend

    C->>H: useTagById(id)
    H->>A: getTagById(id, { signal })
    A->>X: api.get("/tags/:id")
    X->>P: GET /api/proxy/tags/:id
    P->>P: read __Host-lakira_token cookie
    P->>B: GET /tags/:id + Authorization
    B-->>P: 200 { data }
    P-->>X: 200 { data }
    X-->>A: response
    A-->>H: DTO
    H-->>C: view model
```

No layer may be skipped. A component calling axios directly bypasses error normalization, request
cancellation, and the retry policy at once.

## Why the proxy hop is worth it

It exists so the session token can be httpOnly. That is the whole argument: an XSS bug cannot steal
a cookie JavaScript cannot read.

The costs are real — one extra network hop, and server-rendered fetches must forward cookies
explicitly via `getServerAuthHeaders()`. The second cost is where the bugs come from: a forgotten
forward returns 401, which renders as an empty page rather than an error.

## Error normalization

`withApiErrorHandling` converts any failure into a `NormalizedApiError`:

```
{ isAbort, status, code, title, messages[], retryable, raw }
```

Components branch on that shape, never on axios internals. **Check `isAbort` first** — an aborted
request is not a failure, and treating it as one paints an error onto a form the user has already
left.

## Cache keys

Keys are built in the feature's `keys.ts` and nest so a prefix can be invalidated:

```
["tags"]                          → everything
["tags", "list"]                  → all lists
["tags", "detail"]                → all details
["tags", "detail", "abc"]         → one record
```

**Parameters must be normalized before they enter a key.** Trim strings, default optionals, collapse
empties to `undefined`. Otherwise `{ q: "" }` and `{}` are different keys holding the same result,
and invalidating one leaves the other serving stale data. `metric-categories/keys.ts` has a
`normalizeCursor` helper that does exactly this.

## A page of a list starts where the page before it ends

The backend pages by cursor: it can be asked for the rows after a row, and not for page 4. The lists
show numbered buttons, so something has to know where page 4 starts. That is the page before it, in
the query cache, and nothing else.

`useCursorPageQuery` in `src/lib/cursor/` is the one place that does this. When the page before is
missing, or a change has invalidated it, the pages up to it are loaded first, in order, and stay in
the cache. "Next" pressed twice quickly joins the request that is already on its way.

The cost is one request for each page in between that is not in the cache. See
[ADR-0076](../decisions/adr-0076-a-page-of-a-list-starts-where-the-page-before-it-ends.md) for when
that would become too many, and what to do then.

## Invalidation lives in `cache.ts`

A mutation calls a helper from the feature's `cache.ts` rather than invalidating inline. The reason
is discoverability: the set of things a write affects is declared in one file, so the next person
adding a query knows what must invalidate it.

Inline invalidation is how a mutation ends up refreshing the list but not the detail — the exact
shape of `fix-metric-detail-cache-stale-20251130.md`.

## Related

- [`../../reference/routes-and-proxy.md`](../../reference/routes-and-proxy.md)
- [`../../internal/incidents/`](../../internal/incidents/)
- [`../../../.claude/rules/data-access.md`](../../../.claude/rules/data-access.md)
