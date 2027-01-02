---
paths:
  - src/services/api/**
  - src/features/**/api.ts
  - src/features/**/hooks/**
  - src/features/**/keys.ts
  - src/features/**/cache.ts
  - src/app/api/**
  - src/proxy.ts
---

# Data Access

## The two-hop request path

Nothing in the browser talks to lakira-backend directly.

```
component → TanStack Query hook → feature api.ts → axios (src/services/api/api.ts)
          → /api/proxy/[...path]  (Next route handler, injects the bearer token)
          → lakira-backend /api/v1/*
```

`src/services/api/api.ts` resolves its base URL as `/api/proxy` in the browser; on the server it is this server on loopback, `http://127.0.0.1:$PORT` (`resolveSelfOrigin()`), so a server-side call never leaves the container ([ADR-0050](../../docs/explanation/decisions/adr-0050-server-side-calls-carry-the-browsers-address-and-reach-the-proxy-on-loopback.md)). It used to be the public origin, `NEXT_PUBLIC_APP_URL` and its fallbacks, which sent the call out through the reverse proxy and rendered 404 whenever that origin was not this server; `resolveAppOrigin()` now serves `robots.ts`, `sitemap.ts` and the protocol the proxy states in `X-Forwarded-Proto` ([ADR-0059](../../docs/explanation/decisions/adr-0059-the-proxy-writes-its-own-forwarded-and-caching-headers.md)). Never hardcode a backend URL in feature code.

**Only `api.ts` sends a failed request again** ([ADR-0077](../../docs/explanation/decisions/adr-0077-only-the-request-layer-sends-a-failed-request-again.md)). `axios-retry` tries three more times over about 1.5 seconds, when no answer came or it was a 5xx, and **only** for GET/HEAD/OPTIONS or when the caller supplies an `Idempotency-Key` header. A 4xx is never sent again, a 429 included, and `Retry-After` is not waited out. If a POST needs to be safely retriable, pass `idempotencyKey` — do not loosen the retry policy.

A query never has a `retry` of its own; lint refuses one. TanStack Query's retries are off in `src/app/providers.tsx`, because two layers multiply: a failing list was asked for 16 times (#359).

**TanStack Query is the only place that keeps a response** ([ADR-0093](../../docs/explanation/decisions/adr-0093-a-response-is-kept-only-in-tanstack-query.md)). Never keep one in a module-level variable, map or class: on the server every user of the process shares it. A server component makes its own `QueryClient` for each request, as `src/app/(app)/dashboard/page.tsx` does.

### The proxy

`src/app/api/proxy/[...path]/route.ts` reads the httpOnly session cookie and sets `Authorization: Bearer <token>`. It does not forward the browser's `Cookie` header; an operation in `REFRESH_COOKIE_API_PATHS` (`auth/switch-org`, `auth/leave-org`, `auth/sessions` and `auth/sessions/end-others`) is sent the refresh token as `lakira_refresh`, and a retry after a refresh sends the rotated one ([ADR-0066](../../docs/explanation/decisions/adr-0066-the-proxy-sends-the-backend-only-the-refresh-cookie-an-operation-takes.md), [ADR-0073](../../docs/explanation/decisions/adr-0073-the-session-operations-get-the-refresh-cookie.md)).

**It denies by default.** A request without a token is rejected with 401 unless its path is in `PUBLIC_API_PATHS` (`src/lib/auth-paths.ts`), which lists the eight unauthenticated auth entry points and nothing else. That list is derived from the OpenAPI contract, where every other operation declares `security`. Adding a new authed backend resource requires **no change** — it is protected the moment it exists.

This used to be an allowlist of *protected* segments, which was a denylist by omission: `analytics/*` and `admin/_ping` both proxied unauthenticated even though the contract marks them secured.

`src/app/api/auth/*` handles logout and revival directly rather than through the proxy. That is correct, not a bypass: the proxy exists so the **browser** never reaches the backend, and these are already server routes — routing them through the proxy would make the server call itself. Login is the exception and goes through the proxy like any other call; the route that duplicated it was deleted on 2026-09-12 having never been reachable.

**An error body reaches the browser filtered.** On a status of 400 or above the proxy keeps only the keys `normalizeApiError` reads and drops the rest, `stack` included ([ADR-0034](../../docs/explanation/decisions/adr-0034-the-proxy-forwards-only-the-error-keys-the-frontend-reads.md)). A new envelope key needs adding to `src/lib/proxy-error-body.ts` before any component can see it.

**A backend the proxy cannot reach is answered with a 502** and `{ error: "The server could not be reached." }`, logged as `proxy.upstream_unreachable`. If a token refresh succeeded before the retry failed, that 502 still carries the rotated cookies; dropping them would get the session revoked as replay on the next refresh.

The proxy also **captures the backend's `lakira_refresh` out of its `Set-Cookie` and re-issues it as `__Secure-lakira_refresh` against `/api` on this origin**, and clears both cookies on a 401 that refresh could not rescue because the backend refused it. A refresh the backend could not answer leaves the cookies alone and is answered 502, like an unreachable backend (#220). A request from another site (`Sec-Fetch-Site` other than `same-origin` or `none`) never carries the `Strict` refresh cookie, so its failed refresh is answered 401 with both cookies kept (ADR-0056). It strips the header otherwise: the backend scopes its cookie to `Path=/api/v1/auth/refresh`, which this origin does not serve. It removes every `Access-Control-*` header too, so this origin answers with no CORS policy ([ADR-0057](../../docs/explanation/decisions/adr-0057-the-proxy-relays-no-cors-policy.md)).

`src/proxy.ts` gate-checks the same cookie for the paths in `PROTECTED_APP_PATHS`. It **validates the token's `exp` claim**, not just its presence. The signature is deliberately not verified there — that needs the backend's secret, and the backend re-checks every proxied request.

An **expired** token is redirected to `/api/auth/revive`, not to `/login`: the refresh cookie lives on `/api` and a page navigation does not carry it, so only a route under that path can redeem it. Revival rotates the token and continues to `returnUrl`, or, when the backend refuses the refresh token, clears both cookies and falls through to `/login`. Someone who was removed from the organization is told so there, and by the proxy's code `MEMBERSHIP_ENDED` on an open page ([ADR-0091](../../docs/explanation/decisions/adr-0091-a-removed-person-is-told-why-their-session-ended.md)). A revival request that carried no refresh cookie goes to `/login` and clears nothing ([ADR-0056](../../docs/explanation/decisions/adr-0056-state-changing-requests-must-come-from-the-apps-origin.md)). When the backend cannot answer the refresh (unreachable, 5xx, 429, or a redirect, which is not followed) it keeps both cookies and answers 503 with a link to try again (#220). Only a request with no cookie at all goes straight to `/login?returnUrl=…`. See `docs/reference/routes-and-proxy.md` for why widening the cookie's path instead would break rotation.

**Refreshing is coalesced, and that is a correctness requirement.** The backend revokes the entire token family when an already-redeemed refresh token is presented again, so a page firing several queries at once would log the user out the moment its access token expired — every redemption after the first reads as replay. `refreshAccessToken` shares one round trip between concurrent callers and replays the result for 30 seconds afterwards, for requests that left the browser before the rotated cookie arrived. The state is per process; several instances behind a load balancer can still collide. Its second argument is the browser the refresh is for, `{ address, userAgent }`: leave it out and the user's list of sessions names this server instead of their browser (ADR-0075).

### Server-side fetches

An SSR fetch for a protected route must forward the session or it silently 401s. Use `getServerAuthHeaders()` from `src/services/api/serverHeaders.ts`, which builds a `Cookie` header from `next/headers`, and an `X-Forwarded-For` with the browser's address, so the prefetch counts against that user's rate-limit budget (ADR-0050). This is a logged incident, not a hypothetical — see `docs/internal/incidents/`.

## Errors

Every function in a feature `api.ts` is wrapped:

```ts
export const getMetricCategory = (id: string, opts?: RequestOpts) =>
  withApiErrorHandling(
    () => api.get(`/metric-categories/${id}`, opts).then(unwrap),
    "getMetricCategory",
  );
```

The chain is `withApiErrorHandling` → `handleApiError` → `normalizeApiError`. It converts aborts into a `DOMException` so React Query treats them as cancellations rather than failures, logs in non-production, and rethrows.

`NormalizedApiError` is `{isAbort, status, code, title, messages[], retryable, requestId?, raw}`. It already understands the backend's four error envelopes: `{message}`, `{errors:[]}`, `{error}`, and Zod `{issues:[]}`. Render `messages`; do not re-parse `raw` in a component. `requestId` is the backend's `x-request-id` for the failed call, the same id on its log lines and its Sentry events.

**A component renders `handleApiError(error)`, never `error.message`.** The error a hook hands back is the Axios error, whose message is "Request failed with status code 409"; the server's own sentence is on its response. Eight components printed the transport text until 2026-10-10 (audit finding N12). The line to copy is in `LoginForm.tsx`: `useMemo(() => (error ? handleApiError(error).join(", ") : ""), [error])`. Lint enforces it in component files since 2026-10-16; see `.claude/rules/code-style.md` for what the rule cannot see.

**A component with several mutations shows the error of its latest action, not `createError ?? updateError`.** Each mutation keeps its `error` until it runs again, so that order showed a Save refusal after a newer Delete refusal (register row F-29). Keep the error in state: clear it when an action starts, set it in the action's `catch`, and render `handleApiError` on it. `LogForm.tsx` is the one to copy (kit `form-shows-latest-error`, D-01).

**A list tells a refused deletion with `showError(refusalMessage(...), id)`, never above its rows,** where someone who has scrolled down does not see it. It calls `closeError(id)` before a new try (#423, [ADR-0088](../../docs/explanation/decisions/adr-0088-a-page-tells-a-refusal-too.md)).

**A list decides what to show with `listStatus` (`src/utils/list-status.ts`), never from having no rows.** No rows can also mean that the request failed, or is paused without a connection, and `isError` alone misses the second. Four lists told users with data that they had none (#343). A failure shows `ErrorPanel` with `handleApiError`'s text and "Try again"; a list with rows keeps them, and a failed "Load more" says so by its button. When a later page fails, the query drops the rows it was still showing, so the pager stays outside them as the way back. `MetricsPageClient.tsx` is the one to copy.

Two things to know:

- `src/services/api/auth.api.ts` was converted to `withApiErrorHandling` on 2026-09-13. It had caught the Axios error and rethrown `new Error(handleApiError(error).join(", "))`, which discarded the response — the forms then normalized that plain `Error` a second time, hit the `status == null` branch, and rendered **every** auth failure as "We couldn't reach the server". Never flatten an error into a string before the point of display: `withApiErrorHandling` logs outside production, then rethrows the original so one `handleApiError` call at the UI can read the status.
- `fetchUserProfile` rethrows like every other call. It returned `null` until 2026-10-16, which made a 401, a 403 and an outage look the same on the account page (kit `profile-load-errors`, D-01). A caller that wants "no profile" on failure handles the query's error itself; do not bring the `null` back.
- The backend's own docs flag that 4xx/5xx bodies are under-specified in the OpenAPI spec, and its global error handler can emit shapes the spec does not describe. Treat `normalizeApiError` as the compatibility layer and add cases there rather than defensively in features.

Backend rate limits you will hit: 100/15min per IP globally, 50/15min per user, 30/1min on analytics, and 10/hour per IP on `POST /auth/register` (`RATE_LIMIT_REGISTER_IP_MAX`, backend ADR-0053, since backend #127). `api.ts` never sends a 429 again (ADR-0077): each try would spend one of the user's attempts, and the wait can be 15 minutes. `registerUser` sends no `Idempotency-Key` on purpose, so that no other failure is sent again either. `RegisterForm.int.test.tsx` asserts that a 429 goes out once.

## TanStack Query

- **Keys come from `keys.ts`.** Never inline a key array in a hook. Normalize the inputs so equivalent params produce identical keys — an un-normalized cursor produces cache misses that look like a backend bug.
- **Invalidation comes from `cache.ts`.** Mutations call the named helper; they do not inline `queryClient.invalidateQueries`.
- **A change refreshes every list that shows what changed**, other features' lists included. A category's row counts its metrics and a metric's row carries its category, and each change forgot the other's lists, which stay fresh for 30 seconds (#368, #387). Refresh them side by side with `Promise.all`: a form's Save waits for the lists on screen. A `list-invalidation` or `dashboard-invalidation` test beside the hook pins each one.
- One hook file per operation, named `<operation>.<kind>.ts`.
- **A list shown one page at a time uses `useCursorPageQuery`** (`src/lib/cursor/`), and never keeps a cursor of its own. The backend can only be asked for the rows after a row, so a page starts where the page before it in the query cache ends. Pass it the address's page, and wrap the rows in `OutdatedRows` with its `isPlaceholderData`. A list that remembered the cursors itself showed one page's rows under another page's number (#358, [ADR-0076](../../docs/explanation/decisions/adr-0076-a-page-of-a-list-starts-where-the-page-before-it-ends.md)).
- **An address hook parses the address against the defaults**, never against the parameters the page was opened with. As a fallback, those bring back a search, a sort or a page that the user has just cleared (#358).
- Pass `signal` through to axios via `RequestOpts` so React Query can cancel in-flight requests.
- Anything that scopes to a tenant, user, or filter set must have that in the key. A missing scope in a cache key is a cross-account data leak, not a staleness bug.
- Changing the active organization, by a switch or by leaving one, reloads the document (`hardNavigate`), never `router.push` or `router.refresh`: a full load is the only thing that empties every client cache of the previous tenant. See ADR-0020.
- Signing out does the same, for the same reason: the logout mutation clears the whole query cache, and `useSignOut` loads `/login?signedOut=1` with `hardNavigate`, where the login form shows the toast the load would otherwise drop (S-19, #264). Back cannot bring the signed-in page back from the browser's back-forward cache either: `AppShell` hides it as it is stored and reloads it when restored (#286, ADR-0065).
- Signing in and registering load the next page as a new document too, with `hardReplace`, never `router.push` or `router.replace`: the router can have that address stored as one that leads to the sign-in page. The page takes the form's place, so that Back does not lead to it (#427, #410, [ADR-0089](../../docs/explanation/decisions/adr-0089-signing-in-loads-the-next-page-anew.md)).

## The contract

`docs/reference/api/lakira-backend-openapi.json` is a synced snapshot of the backend's spec — never hand-edited. `src/types/api/generated/**` is generated from it. Run `/sync-api-types` when the backend ships a change; `npm run api:spec:check` and `npm run api:types:check` fail CI on drift.

Hand-written DTOs still live in `src/types/dtos/*.dto.ts` and are being replaced by generated types feature by feature. When you touch a feature, prefer the generated type; if it disagrees with the hand-written one, the generated type is right.

The response envelope is `{status, message, data}`; unwrap it with the helpers in `src/types/generics/ApiResponse.ts` (`unwrap`, `isSuccess`, `unwrapOrNull`).
