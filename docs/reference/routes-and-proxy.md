# Routes and the proxy

The route map, the `@modal` interception contract, and how a browser request reaches the backend.

## The request path

Every backend call makes the same hop. There is no direct browser→backend request:

```
component → query hook → feature api.ts → axios (src/services/api/api.ts)
          → /api/proxy/[...path] → lakira-backend
```

The proxy exists so the session token never reaches client JavaScript. It lives in an httpOnly
cookie (`__Host-lakira_token`) that only the server can read.

## The proxy handler

`src/app/api/proxy/[...path]/route.ts`. One handler exported as GET, POST, PUT, PATCH, DELETE, and
OPTIONS.

**Base URL resolution** is `getApiBaseUrl()` in `src/lib/env.ts`, resolved per request:

```
API_URL  →  NEXT_PUBLIC_API_BASE_URL  →  http://localhost:8001/api/v1  (development only)
```

In production there is no fallback: if neither variable is set, `getApiBaseUrl()` throws and the
proxy returns a 500 naming the missing configuration, rather than sending a request to
`undefined/...`.

Prefer `API_URL`: it is server-only, so it never ships to the browser. See
[`configuration.md`](./configuration.md).

**What it does per request:**

1. Joins the catch-all segments onto the base URL and copies the query string across.
2. Reads the `__Host-lakira_token` cookie. If present, sets `Authorization: Bearer <token>`; if absent,
   explicitly deletes any inbound `Authorization` header rather than forwarding it.
3. Forwards all headers except `connection`, `cookie`, `content-length`, `host`, `x-request-id`,
   `x-real-ip`, `forwarded` and every `x-forwarded-*`. The browser's cookies are the proxy's to read:
   the backend is sent the access token as the bearer header, and the refresh token, as
   `lakira_refresh`, only on an operation in `REFRESH_COOKIE_API_PATHS`: `auth/switch-org`,
   `auth/leave-org`, `auth/sessions` and `auth/sessions/end-others`
   ([ADR-0066](../explanation/decisions/adr-0066-the-proxy-sends-the-backend-only-the-refresh-cookie-an-operation-takes.md),
   [ADR-0073](../explanation/decisions/adr-0073-the-session-operations-get-the-refresh-cookie.md)). The backend takes an incoming request id as its
   own, so a browser may not send one; the proxy sends the id it minted for its own log lines
   instead, and the backend echoes it on the response, which reaches the browser
   ([log events](./log-events.md#the-request-id)). The backend rate-limits by client address, so the proxy writes
   `X-Forwarded-For` itself: the rightmost entry of the one it received, which the reverse proxy
   in front of the app wrote, and only when that entry is a bare IP address
   ([ADR-0049](../explanation/decisions/adr-0049-the-proxy-forwards-the-client-address-the-reverse-proxy-reported.md)).
   It writes `X-Forwarded-Proto` from the protocol of `resolveAppOrigin()`, which the backend's
   HTTPS check reads, and sends no `X-Forwarded-Host`
   ([ADR-0059](../explanation/decisions/adr-0059-the-proxy-writes-its-own-forwarded-and-caching-headers.md)).
4. Reads a request body into memory, so the retry in step 6 can send it again, and forwards its
   bytes unchanged. It reads at most 1 MiB, the backend's own `REQUEST_BODY_LIMIT`: past that, or
   past a declared `Content-Length` over it, it answers `413` with the backend's envelope and
   forwards nothing
   ([ADR-0055](../explanation/decisions/adr-0055-the-proxy-caps-a-request-body-at-the-backends-limit.md)).
   The response body is streamed, except an error response's (step 8) and a token-issuing one's
   (see "Switching organization" and ADR-0025).
5. Uses `redirect: "manual"` — upstream redirects are passed through, not followed.
6. On a `401`, redeems the refresh cookie once and retries. The refresh carries the browser's address
   and `User-Agent`, the latter cut at 512 characters: the backend lists a session under the name of
   its last refresh
   ([ADR-0075](../explanation/decisions/adr-0075-a-refresh-carries-the-browsers-user-agent.md)).
   `/api/auth/revive` sends the same two. If the backend refuses the refresh,
   clears both session cookies so the next navigation reaches the login form rather than looping
   on a dead token. The `401` says `SESSION_EXPIRED`, or `MEMBERSHIP_ENDED` when the refresh was refused
   because the user is no longer in the session's organization
   ([ADR-0091](../explanation/decisions/adr-0091-a-removed-person-is-told-why-their-session-ended.md)).
   If it cannot answer (unreachable, 5xx, 429 or a redirect), answers `502` and keeps both
   cookies, so a backend restart does not end the session (#220). A request whose
   `Sec-Fetch-Site` names another site never carries the `Strict` refresh cookie, so its failed
   refresh gets the same `401` with both cookies kept
   ([ADR-0056](../explanation/decisions/adr-0056-state-changing-requests-must-come-from-the-apps-origin.md)).
7. Strips the backend's `Set-Cookie`, but first captures the backend's `lakira_refresh` out of it and
   re-issues it as `__Secure-lakira_refresh`, scoped to this origin's `/api` (ADR-0062). Login runs as `POST /api/proxy/auth/login`, so this is the
   only point that cookie passes through — dropping it wholesale, as the proxy used to, is what
   ended every session when its 15-minute access token expired. It also removes every
   `Access-Control-*` header: the backend's CORS policy is written for the backend's origin, and
   the browser reaches the proxy same-origin, so this origin sets none
   ([ADR-0057](../explanation/decisions/adr-0057-the-proxy-relays-no-cors-policy.md)).
8. On a status of `400` or above, reads the body, up to 64 KiB, and rebuilds it from the keys
   `normalizeApiError` reads: `status`, `message`, `error`, `code`, `errors[{ field, message }]`
   and `issues[{ message }]`. Everything else, `stack` included, is dropped. A body that is not a
   JSON object, or is larger, is replaced with an empty one and logged as
   `proxy.error_body_dropped` (`src/lib/proxy-error-body.ts`;
   [ADR-0034](../explanation/decisions/adr-0034-the-proxy-forwards-only-the-error-keys-the-frontend-reads.md)).

**A state-changing request from another origin is refused.** A `POST`, `PUT`, `PATCH` or
`DELETE` whose `Sec-Fetch-Site` is anything but `same-origin` or `none`, or, without that header,
whose `Origin` names a host other than the request's `Host`, gets a `403`
(`{ error: "Cross-origin request refused", code: "CROSS_ORIGIN" }`) before the session check and
before any of the body is read; nothing is forwarded. A request with neither header, which no
browser sends on these methods, is forwarded. `POST /api/auth/logout` applies the same check
(`isCrossOriginUnsafeRequest`, `src/lib/request-origin.ts`;
[ADR-0056](../explanation/decisions/adr-0056-state-changing-requests-must-come-from-the-apps-origin.md)).
The order is: an invalid path `400`, then this `403`, then the session `401`, then the body cap
`413`.

**Auth enforcement denies by default.** A request with no token gets a `401` without reaching the
backend, unless its full path is one of the public auth entry points in `PUBLIC_API_PATHS`
(`src/lib/auth-paths.ts`):

```
auth/login · auth/register · auth/logout · auth/refresh
auth/forgot-password · auth/reset-password · auth/verify-email
auth/confirm-email-change
```

That list comes from the OpenAPI contract, where every other operation declares `security`. Paths
are matched **whole**, not by prefix, so `auth/profile` and `auth/switch-org` — both secured
upstream — still require a token.

Adding a backend resource needs no change here: it is protected from the moment it exists.

> Until 2026-08-27 this was inverted — an allowlist of _protected_ first segments, which meant
> every unlisted path proxied unauthenticated. `analytics/*` and `admin/_ping` were both exposed
> that way despite the contract marking them secured.

## Middleware

`src/proxy.ts` cookie-gates the page routes, separately from the API proxy. (Next 16 renamed the `middleware` convention to `proxy`; it is unrelated to `src/app/api/proxy`. The file has to sit beside `app` — `src/` here — and until 2026-09-12 it was `middleware.ts` at the repository root, so it never ran.)

```
/dashboard  ·  /metrics  ·  /metric-categories  ·  /account
```

matched as `/<path>/:path*`. The gate checks the token's `exp` claim, not merely that a cookie
exists. A request with no cookie at all is redirected to `/login?returnUrl=<target>`.
Sign-out loads `/login?signedOut=1` as a new document; the flag only makes the login page show
"Logged out successfully", and the page drops it from the address (S-19, #264).

An expired token is **not** sent to `/login`. The backend pairs a 15-minute access token with a
refresh token that lasts 14 days unused, and at most 30 days from the sign-in (lakira-backend #468),
so expiry is routine rather than the end of a session. The refresh cookie is
scoped to `/api` and a page navigation therefore does not carry it, which leaves the gate
unable to read it, let alone redeem it — so the request is redirected to `/api/auth/revive`
instead, which sits under that path and can. That route rotates the token, writes both cookies and
continues to `returnUrl`; when the backend refuses the refresh token it clears both cookies and
falls through to `/login`. For someone who was removed from the session's organization that is
`/login?membershipEnded=1`, without `returnUrl`: the form says why, and signing in leads to the
dashboard (ADR-0091). A request that carried no refresh cookie goes to `/login` with both
cookies left as they were, since nothing was tested (ADR-0056); `/login` reads an unusable access
token as no session. When the backend cannot answer (unreachable, 5xx, 429, or a redirect) it keeps both
cookies and answers 503 with a page linking back to itself (#220): a redirect would come straight
back through the gate. Every exit is a usable session, the login form or that page, so the redirect
terminates.

Neither the refresh call nor `/api/auth/logout`'s call to the backend follows a redirect: both
carry a token, so a 3xx is answered where it lands, as the proxy's own calls are (S-23, #269). A
3xx from refresh counts as the backend not answering and is logged as `auth.refresh.redirected`;
one from sign-out is logged as rejected, and the cookies are cleared all the same.

Widening the refresh cookie to `/` instead would break rotation. `getServerAuthHeaders()` forwards
every cookie it can see, so a server component rendering through the proxy would start redeeming
refresh tokens on navigation — and its `Set-Cookie` goes to an internal fetch and is discarded, so
the rotated value would never reach the browser. The next request would present the superseded
token, which the backend reads as replay and answers by revoking the whole family.

## SSR must forward the cookie

A server component fetching from the proxy does **not** automatically carry the browser's cookies.
It must forward them explicitly via `getServerAuthHeaders()` in `src/services/api/serverHeaders.ts`,
which also sends the browser's address as `X-Forwarded-For`. The call goes to this server on
loopback, `http://127.0.0.1:$PORT`, not to the public origin, so the reverse proxy never sees it and
the address arrives as sent
([ADR-0050](../explanation/decisions/adr-0050-server-side-calls-carry-the-browsers-address-and-reach-the-proxy-on-loopback.md)).

Forgetting this produces a silent `401` rather than an error — the page renders empty instead of
failing loudly. Two of the four logged incidents trace back to this class of bug; see
[`../internal/incidents/`](../internal/incidents/).

## Switching organization

`OrganizationSwitcher` on `/organization` calls `POST /api/proxy/auth/switch-org` with the target
`organizationId`. That path is secured, so the proxy requires a session as for any other. It also
sends the browser's refresh token as `lakira_refresh`, which the backend requires since
lakira-backend #428 and answers 401 without. The backend checks the membership (403 otherwise),
rotates the refresh token within its family, returns a new access token in the body, and sets the
new refresh cookie. When the switch is retried after a refresh, the retry carries the refresh token
the refresh returned: the one it redeemed, sent again, would read as reuse and revoke the whole
family
([ADR-0066](../explanation/decisions/adr-0066-the-proxy-sends-the-backend-only-the-refresh-cookie-an-operation-takes.md)).

The proxy stores both on that one response: the access token becomes the session cookie and is
removed from the body, and the refresh cookie is re-scoped to this origin
([ADR-0025](../explanation/decisions/adr-0025-the-proxy-sets-the-session-cookie.md)). Login,
registration and `auth/refresh` are handled the same way. If the backend's success carries no usable
token, the proxy answers 502 and clears both cookies, so the browser is never left with one
organization's access token and another's refresh cookie.

The client then loads `/dashboard` as a full document, never a client-side navigation: that is what
empties every client cache of the previous organization
([ADR-0020](../explanation/decisions/adr-0020-changing-organization-reloads-the-document.md)).

### Leaving one

"Leave" on the same page calls `POST /api/proxy/auth/leave-org` with the `organizationId` that is
open (#428). The backend ends the user's own membership of it, and answers as for a switch: the
session goes on in the organization they have been in the longest, or in a new, empty one. The proxy
and the client then do what they do after a switch.

| Answer                                   | What the page does                                                                                                                                                                      |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400: they are the only owner             | Says that they have to make someone else an owner first. The button is not offered when the page knows it                                                                               |
| 403: another organization is open by now | Loads `/organization?notLeft=1` as a new document, for the organization that is open. The flag only makes the page say that nothing was changed, and the page drops it from the address |
| No answer, or a 5xx                      | Says so in the dialog, and asks for the organizations and the members again, since they may have left                                                                                   |

A leave spends the refresh token and ends the membership of the old access token at the same moment.
A request that another tab sends just then is refused, and its refresh presents the spent token, which
the backend reads as reuse: the session ends, and the user signs in again.

## Route map

Two route groups: `(app)` for the authenticated shell, `(auth)` for login and register.

```
src/app/
  (auth)/           login/  register/
  (app)/
    account/
    dashboard/
    metrics/
      new/  [metricId]/{edit, logs/{new, [logId]}, settings/edit}
      @modal/{default, (.)new, (.)[metricId]/edit}
      [metricId]/@modal/{default, (.)edit}
      [metricId]/logs/@modal/{default, (.)[logId]}
      [metricId]/settings/@modal/{default, (.)edit}
    metric-categories/
      new/  [categoryId]/{edit, metrics/{new, [metricId]}}
      @modal/{default, (.)new, (.)[categoryId]/edit}
      [categoryId]/@modal/{default, (.)edit, (.)metrics/[metricId]}
  api/
    proxy/[...path]/    auth/{login,logout,session}/    security/csp-report/
```

URL builders are centralized in `src/lib/routes.ts` (`authRoutes`, `metricRoutes`,
`metricCategoryRoutes`, `dashboardRoute`, `buildPath`). Build links through those rather than
writing path strings inline.

## The `@modal` invariant

Intercepted routes render a modal over the current page. Three rules. Breaking one of the first two
fails loudly, and has already caused one incident. Breaking the third shows no error:

1. **Every layout in a tree containing an `@modal` slot must render `{modal}` alongside
   `{children}`.** Omit it and Next throws `Invalid interception route`.
2. **Every `@modal` directory needs a `default.tsx`**, or the slot has nothing to render on a hard
   navigation.
3. **An `@modal` slot goes beside the layout of the page the dialog opens over.** It is a prop of
   that layout, and its interceptors match only from addresses under its folder. Anywhere else the
   dialog's address opens as a page of its own. So `metrics/[metricId]` of a category is intercepted
   in `[categoryId]/@modal`, and not in a slot under `metrics/` (#344).
   `src/app/__tests__/parallel-route-interceptors.test.ts` fails for a slot with no layout.

Postmortem: [`../internal/incidents/fix-metric-modal-routing-20251130.md`](../internal/incidents/fix-metric-modal-routing-20251130.md).

## Related

- [`../explanation/architecture/`](../explanation/architecture/) — why the layers are shaped this way
- [`../../.claude/rules/data-access.md`](../../.claude/rules/data-access.md) — query keys and cache invalidation
- [`../../.claude/rules/security.md`](../../.claude/rules/security.md) — cookie, CSP, proxy auth
