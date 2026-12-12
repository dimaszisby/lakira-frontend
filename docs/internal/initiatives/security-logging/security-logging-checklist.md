# Security logging - Checklist

## Phase 1 - The context

- [x] `src/lib/log-context.ts` - the store in a `globalThis` slot; `withLogContext`, `actorFor`
      (HMAC), `readCookie` (as Next reads it), `setActor`, `clearActor`, `currentRequestId`,
      `reportLogActorKey`
- [x] `src/lib/logger.ts` - reads the slot, imports nothing from `node:`, drops a call's `actor`,
      lets a context `requestId` win
- [x] `src/lib/env.ts` - `getLogActorKey()`, `undefined` when unset or under 32 characters
- [x] `src/instrumentation.ts` - `logging.actor_key_missing` once at startup without a key. Moved
      from `startMonitoring`, which returns early without a Sentry DSN
- [x] `src/lib/__tests__/log-context.test.ts` - `actorFor`; the parser against `NextRequest` on
      hostile headers; fields inside a context and none outside; interleaved contexts; a call's
      own `actor` dropped; `withLogContext`, `setActor`, `clearActor`, `reportLogActorKey`

## Phase 2 - The routes

- [x] The proxy, `auth/logout`, `auth/revive` - run in the context with a minted request id
- [x] `observability/client-error`, `observability/web-vitals`, `security/csp-report` - run in
      the context with no actor (D-05)
- [x] The proxy - no actor on a public path until it issues a session (D-05); `setActor` with the
      issued token before `proxy.session.issued`
- [x] The proxy's upstream calls, the logout call and `performRefresh` - send `x-request-id`
- [x] `proxy.upstream_error` - its own `requestId` read removed
- [x] `reportRequestError` - logs in a context with the actor from the cookie header
- [x] `src/__tests__/route-handlers-log-context.test.ts` - every `route.ts` handler runs in the
      context; fails closed on the export shapes it does not accept
- [x] Proxy, logout, revive, auth-refresh, client-error, instrumentation and monitoring tests

## Phase 3 - The failed sign-in

- [x] `src/lib/auth-paths.ts` - `isSignInApiPath`, case-insensitive like its neighbours
- [x] The proxy - `proxy.sign_in.failed` at `warn` for a 401 or 429 from `POST auth/login`
- [x] Proxy route test - logged with its status in any case of the path; no email or password in
      any line; not for a 400 or another path's 401

## Phase 4 - The inventory and the docs

- [x] `docs/reference/log-events.md` - every event; `actor`; `requestId`; redaction; where the
      logs go
- [x] `src/__tests__/log-events-doc.test.ts` - names and levels agree; no documented field is one
      the logger redacts by name
- [x] `LOG_ACTOR_KEY` - `.env.example`, `docs/reference/configuration.md`,
      `docs/reference/environments.md`, `docs/reference/production-image.md`,
      `.claude/rules/environment.md`
- [x] `docs/README.md` (the reference index; there is no `docs/reference/README.md`) and
      `.claude/rules/security.md` link the page; `routes-and-proxy.md` and
      `plug-in-error-monitoring.md` updated
- [x] `docs/internal/initiatives/README.md` - the kit listed as active
- [x] Remediation tracker - S-24 Fixed, with 16.4.3 noted as waiting on #194
- [x] ADR-0063 (D-03, D-05) and ADR-0064 (D-04) - Proposed until merge; indexed; banners added

## Discovered

- [x] Found: the proxy tries a refresh on a 401 from `auth/login` -> out of scope, to be filed as
      an issue with the owner's OK
- [x] Found in review: the cookie parser disagreed with Next's -> in scope, Phase 1
- [x] Found in review: the sign-in match was case-sensitive -> in scope, Phase 3
- [x] Found in review: an actor where nothing checks the token -> in scope, D-05 (owner's choice)
- [x] Found in review: the route scan missed export shapes -> in scope, Phase 2
- [x] Found in review: `hadRefreshToken` and `hasToken` were always redacted -> in scope, renamed
      `reason` and `received`
- [x] Found in review: the proxy wrote a `console.error` outside the logger -> in scope, now
      `proxy.api_base_url_missing`
- [ ] Found in review: the proxy's own early answers carry no `x-request-id` -> out of scope,
      recorded in ADR-0064; to be filed as an issue with the owner's OK

## Acceptance

- [x] AC-1 - a machine checked it | `src/__tests__/log-events-doc.test.ts`
- [x] AC-2 - a machine checked it | `log-context.test.ts`, the route-handler scan, the proxy,
      revive and monitoring tests; the client-error and proxy tests for where there is none
- [x] AC-3 - a machine checked it | `log-context.test.ts`, `instrumentation.test.ts`
- [x] AC-4 - a machine checked it | the proxy route test
- [x] AC-5 - a machine checked it | the proxy route test
- [x] AC-6 - a machine checked it | the proxy, logout, revive and auth-refresh tests
- [x] AC-7 - I checked it | the page's "Where the logs go" section, read against ADR-0024 and the
      logger

Each change was broken on purpose and its tests seen to fail, 18 times in all, then restored.

## Gates

- [x] lint
- [x] css lint
- [x] typecheck
- [x] format
- [x] unit tests
- [x] integration
- [x] spec drift
- [x] build
- [ ] e2e - skipped locally: no user-facing change; CI runs it
- [ ] e2e (stack) - skipped: the local backend image is behind backend `dev`, and the suite would
      need a test user
