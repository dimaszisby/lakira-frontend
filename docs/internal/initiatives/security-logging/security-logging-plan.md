# Security logging - Plan

- **Status:** Done
- **Appetite:** 4 days - past that, cut scope rather than extend
- **Date:** 2026-12-12

## Context and goals

Audit 2026-11-28 finding S-24 (Low; ASVS 5.0.0 16.1.1, 16.2.1, 16.3.1, 16.4.3; CWE-778,
CWE-223). The logger is careful about what it writes (ADR-0027, ADR-0029), but:

- nothing lists the events it writes (16.1.1). There are 32, in 9 files;
- no line says who acted, or ties a line to the backend's lines for the same request (16.2.1).
  The backend stamps an `x-request-id` on its own lines; the proxy sees it only on a 5xx;
- a failed sign-in is not logged: the proxy logs a backend status only from 500 up (16.3.1);
- `info` and `warn` stay on the host's stdout (16.4.3). The `LogSink` seam exists
  (`setLogSink`, `src/lib/logger.ts`); nothing is deployed to ship to (#194).

When this lands, an operator can read which events exist and what they mean, follow one session's
requests through the logs without learning who the user is, follow one request from the proxy into
the backend's lines, and see failed sign-ins.

## Acceptance criteria

- **AC-1** - `docs/reference/log-events.md` lists every event the app writes, with its level, its
  fields and the file that writes it, and a unit test fails when the code and the page disagree
  on an event's name or level.
  _Why:_ ASVS 16.1.1; an inventory nobody checks drifts the first time an event is added.
- **AC-2** - Every line written for a request carrying a session cookie has an `actor` field where
  something checks the token: the proxy on a protected path, `/api/auth/logout`,
  `/api/auth/revive` and `server.request_error`; and on a public proxy path from the session it
  issues. `actor` is HMAC-SHA256 of the token's `id` claim under `LOG_ACTOR_KEY`, as the first 16
  hex characters, computed from the cookie as Next reads it. It never holds the email or the id.
  The browser-report routes and a public proxy path before it issues a session carry none. A test
  fails when a route handler does not run in the context.
  _Why:_ ASVS 16.2.1 "who", with no direct identifier in the logs (D-03), and no actor anyone could
  forge without a record to disprove it (D-05, narrowed after review on 2026-12-12).
- **AC-3** - A line has no `actor` field at all when the request carried no session cookie, when
  it was written outside a request, or when `LOG_ACTOR_KEY` is unset or shorter than 32
  characters; in the last case one `logging.actor_key_missing` warning is written at startup and
  no request fails.
  _Why:_ an absent field cannot be mistaken for an actor, and a logging key must never take the
  app down.
- **AC-4** - A request that issues a session (sign-in, registration, organization switch,
  refresh) logs `proxy.session.issued` with the issued token's actor, not the previous cookie's.
  _Why:_ that line is the successful half of ASVS 16.3.1; the wrong actor there would mislead
  exactly when it matters.
- **AC-5** - A 401 or a 429 from `POST auth/login`, in any case, through the proxy is logged at `warn` as
  `proxy.sign_in.failed` with its status; nothing from the request body or its headers is logged.
  _Why:_ ASVS 16.3.1, the failed half; 429 is the rate limiter refusing, a brute-force signal.
- **AC-6** - Every line written by the proxy, `/api/auth/logout` and `/api/auth/revive` carries
  `requestId`, a UUID minted for that request, and every call those routes make to the backend,
  the refresh call included, sends the same value as `x-request-id`.
  _Why:_ ASVS 16.2.1 "where" and "when" across both services; the backend's line for the same id
  also shows whether it accepted the token behind a claimed actor (D-04).
- **AC-7** - The reference page's "Where the logs go" section states what leaves the process today
  and that shipping `info` and `warn` waits on #194, naming the seam it will use.
  _Why:_ ASVS 16.4.3 cannot be met before there is a deployment to ship from (D-02).

## Open questions

None. The actor's derivation was asked on 2026-12-11 and asked again on 2026-12-12 with a finding
the first question lacked (D-01, superseded by D-03). The request id was asked on 2026-12-12 (D-04).

## Out of scope

- Shipping the logs anywhere (#194, D-02).
- An actor on the backend's own lines.
- The browser: `logger` writes nothing there by design.
- A 401 from `auth/change-password` or `auth/change-email`: behind the proxy's refresh-and-retry it
  cannot be told from an expired session, and the backend is the authority on both.
- The proxy attempting a refresh on a 401 from `auth/login` (`route.ts:224`). Found while
  planning; filed as its own issue with the owner's OK.

## Decisions expected

- D-02 - Shipping waits on the deploy. Settled.
- D-03 - The actor is a keyed HMAC, carried in a request context. Settled; promoted to ADR-0063 at
  the end.
- D-04 - The proxy mints the request id and sends it to the backend. Settled; promoted to
  ADR-0064 at the end, since it is a header contract with lakira-backend.
- D-05 - An actor only where something checks the token. Settled after review on 2026-12-12;
  promoted with D-03 to ADR-0063.

## Phases

### Phase 1 - The context

- `src/lib/log-context.ts`, server only:
  - an `AsyncLocalStorage<{ actor?: string; requestId?: string }>`, registered in a `globalThis`
    slot under `Symbol.for`, as the sink is;
  - `withLogContext(handler, { requestId })`, which reads the session cookie from the request's
    `Cookie` header, so the handler and every function it awaits run inside the context;
  - `actorFor(token)`: decode with `decodeJwtPayload`, take a non-empty string `id`, and return
    the HMAC, or `undefined` without a key;
  - `setActor(token)`, for the proxy once it has issued a session; `currentRequestId()`.
- `src/lib/logger.ts` reads the slot and imports nothing from `node:`, since it is written to run
  in the browser and on the edge too. `log()` writes the context's fields after the call's own, so
  no call can overwrite `actor` or `requestId`; redaction runs over the result as before.
- `src/lib/env.ts`: `getLogActorKey()` in the server segment; `undefined` when unset or shorter
  than 32 characters.
- `src/instrumentation.ts` writes `logging.actor_key_missing` once without a key. (Planned for
  `startMonitoring`, which returns early without a Sentry DSN.)

### Phase 2 - The routes

- All six route handlers run in `withLogContext`. The proxy, logout and revive mint a request id;
  the three telemetry routes make no backend call and take no actor (D-05).
- The proxy's upstream calls, the logout call and `performRefresh` send `currentRequestId()` as
  `x-request-id`. `proxy.upstream_error` drops its own `requestId` read, which the backend echoes.
- The proxy calls `setActor` with the issued token before logging `proxy.session.issued`.
- `reportRequestError` derives the actor from the request's cookie header.
- `src/__tests__/route-handlers-log-context.test.ts` fails when a `route.ts` under `src/app/api`
  exports a handler that does not run in the context.

### Phase 3 - The failed sign-in

- The proxy logs `proxy.sign_in.failed` at `warn` with `{ status }` for a 401 or 429 from
  `POST auth/login`.

### Phase 4 - The inventory and the docs

- `docs/reference/log-events.md`: one row per event (name, level, fields, file, meaning); then
  `actor`, `requestId`, redaction, and where the logs go.
- `src/__tests__/log-events-doc.test.ts` compares the page's name and level pairs with every
  `logger.<level>(` and `log("<level>", ...)` call in `src/`, resolving an `UPPER_SNAKE` constant,
  and fails on a name that is neither a literal nor a constant.
- `LOG_ACTOR_KEY` in `.env.example`, `docs/reference/environments.md` and
  `.claude/rules/environment.md`; links from the reference index and `.claude/rules/security.md`;
  the kits index; the remediation tracker.
- At the end, D-03 and D-04 promoted to ADR-0063 and ADR-0064, Proposed until merge.

## Risks and trade-offs

- **The actor is claimed, not verified.** The proxy does not check the token's signature; the
  backend does. A forged cookie that names a real user id, which any member of that user's
  organization can read, puts that user's actor on the lines written before the backend refuses
  it. The backend's line with the same `requestId` shows the refusal (D-04); where no such line
  exists, there is no actor (D-05).
- **A shared refresh carries its starter's ids.** Concurrent callers share one refresh round trip
  (`refreshAccessToken`), so its lines and its `x-request-id` are the first caller's. Sharing a
  refresh token means sharing a session, so the actor is the same.
- **`actor` is the session the request carried.** A failed sign-in from a browser that still holds
  another session's cookie carries that session's actor. The page says so.
- **Rotating `LOG_ACTOR_KEY` changes every actor**, so lines before and after cannot be joined by
  actor. They still join by time and request id.
- **The doc test reads source text.** An aliased call (`const warn = logger.warn`) escapes it. The
  page says so.

## Rollback

No deploy is in scope. Unsetting `LOG_ACTOR_KEY` removes `actor` from every line without a code
change.

## Security and data

- **Personal data in logs:** the email claim is never read; the id is read only to compute the
  HMAC, and neither is stored or logged.
- **New secret:** `LOG_ACTOR_KEY`, server only, never `NEXT_PUBLIC_`, read only through
  `src/lib/env.ts`. It must be provisioned per environment with #194. Whoever holds it and the
  user ids can link a line to its user; that is the investigation path, and it stays with
  operators.
- **Third party:** `actor` and `requestId` reach Sentry on `error` lines when `SENTRY_DSN` is set.
  Both are pseudonymous; neither identifies a user without the key and the database.
- **Header to the backend:** the proxy already drops a browser-sent `x-request-id`; the value it
  sends is its own UUID, which passes the backend's pattern (`^[A-Za-z0-9._-]{1,64}$`).

## Observability

This is the observability change. The 2am questions it answers: "which requests did this session
make before the error?" by `actor`, and "what did the backend do with this request?" by
`requestId`.

## References

- Issue #270; findings log S-24; ASVS 5.0.0 V16.
- ADR-0024 (Sentry server only), ADR-0027 (scrubbing in the logger), ADR-0029 (console scrubbing).
- lakira-backend `src/shared/middleware/request-id.ts` and its ADR-0080: the header it honours.
- `GET /organizations/{id}/members` in the contract: every member's `userId` with its `email`,
  readable by any member. The reason for D-03.
