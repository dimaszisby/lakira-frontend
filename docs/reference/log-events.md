# Log events

Every event this app's server writes to its log, what each one means, and what every line
carries. For an operator reading the logs, and for whoever adds an event.

The logger is `src/lib/logger.ts`: one JSON object per line on stdout, server side only.
`src/__tests__/log-events-doc.test.ts` fails when the events table below and the code disagree on
an event's name or level. It does not read the fields column; review keeps that true.

## Every line

| Field       | Holds                                                                                |
| ----------- | ------------------------------------------------------------------------------------ |
| `level`     | `debug`, `info`, `warn` or `error`. `debug` is dropped in production; none exists    |
| `msg`       | The event's name, from the table below                                               |
| `time`      | ISO 8601, UTC                                                                        |
| `actor`     | Which session the request carried, as a keyed hash. See [The actor](#the-actor)      |
| `requestId` | Which request it was, shared with the backend. See [The request id](#the-request-id) |

`actor` and `requestId` come from the request's log context (`src/lib/log-context.ts`). `actor`
comes from nowhere else: the logger drops one a call passes. A context `requestId` wins over a
call's; `client.error` is the one event that passes its own (see its row). A line has neither
field, rather than an empty one, when there is nothing to put in it:

| Lines written by                                                                                      | `actor`                             | `requestId` |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------- |
| The proxy on a protected path, `/api/auth/logout`, `/api/auth/revive`, and the refresh code they call | yes                                 | yes         |
| The proxy on a public path (sign-in, registration and the rest of `PUBLIC_API_PATHS`)                 | only from `proxy.session.issued` on | yes         |
| `/api/observability/client-error`, `/api/observability/web-vitals`, `/api/security/csp-report`        | no                                  | no          |
| `server.request_error`                                                                                | yes, from the cookie                | no          |
| Startup: `monitoring.*`, `logging.actor_key_missing`                                                  | no                                  | no          |

## Events

| Event                              | Level | Fields                                                                                                   | Written by                                        | Means                                                                                                                                                                                                             |
| ---------------------------------- | ----- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth.logout.cross_origin`         | warn  | none                                                                                                     | `src/app/api/auth/logout/route.ts`                | A sign-out from another origin, refused with 403; nothing cleared (ADR-0056)                                                                                                                                      |
| `auth.logout.upstream.rejected`    | warn  | `status`                                                                                                 | `src/app/api/auth/logout/route.ts`                | The backend refused the sign-out call, or redirected it, which is not followed; the cookies are cleared anyway                                                                                                    |
| `auth.logout.upstream.unreachable` | warn  | `error`                                                                                                  | `src/app/api/auth/logout/route.ts`                | The backend could not be reached; the cookies are cleared anyway, and the refresh token lives until it expires                                                                                                    |
| `auth.refresh.malformed`           | error | `received`                                                                                               | `src/lib/auth-refresh.ts`                         | The backend answered a refresh 2xx with no usable token; the session ends. `received` is the type the token arrived as                                                                                            |
| `auth.refresh.redirected`          | error | `status`                                                                                                 | `src/lib/auth-refresh.ts`                         | The backend answered a refresh with a redirect, not followed; the session is kept (ADR-0054). A misconfiguration                                                                                                  |
| `auth.refresh.rejected`            | info  | `status`                                                                                                 | `src/lib/auth-refresh.ts`                         | The backend refused the refresh token; the session ends. Routine when a token expires                                                                                                                             |
| `auth.refresh.unavailable`         | warn  | `status`                                                                                                 | `src/lib/auth-refresh.ts`                         | The backend answered a refresh 5xx or 429; the session is kept (ADR-0054)                                                                                                                                         |
| `auth.refresh.unreachable`         | warn  | `error`                                                                                                  | `src/lib/auth-refresh.ts`                         | The refresh could not reach the backend, or timed out after 5 seconds; the session is kept                                                                                                                        |
| `auth.revive.failed`               | info  | `reason`                                                                                                 | `src/app/api/auth/revive/route.ts`                | Revival could not continue the session; the user goes to `/login`. `reason` is `nothing_to_redeem` (no refresh cookie) or `refused`                                                                               |
| `auth.revive.succeeded`            | info  | none                                                                                                     | `src/app/api/auth/revive/route.ts`                | An expired session was revived and the user continues to where they were going                                                                                                                                    |
| `auth.revive.unavailable`          | warn  | none                                                                                                     | `src/app/api/auth/revive/route.ts`                | The backend could not answer the refresh; the 503 page, with both cookies kept                                                                                                                                    |
| `client.error`                     | error | `kind`, `message`, `stack`, `digest`, `requestId`, `path`, `userAgent`                                   | `src/app/api/observability/client-error/route.ts` | An error the browser reported. Every field but `userAgent` is the browser's; its `requestId` is the backend id of the call that failed                                                                            |
| `csp.report.invalid`               | warn  | none                                                                                                     | `src/app/api/security/csp-report/route.ts`        | A CSP report that could not be read                                                                                                                                                                               |
| `csp.report.oversized`             | warn  | `maxBytes`                                                                                               | `src/app/api/security/csp-report/route.ts`        | A CSP report over the byte cap, refused unread                                                                                                                                                                    |
| `csp.violation`                    | warn  | `documentUri`, `violatedDirective`, `blockedUri`, `sourceFile`, `lineNumber`, `disposition`, `userAgent` | `src/app/api/security/csp-report/route.ts`        | The browser reported a Content Security Policy violation. Every field is the browser's                                                                                                                            |
| `logging.actor_key_missing`        | warn  | `minLength`                                                                                              | `src/lib/log-context.ts`                          | At startup: `LOG_ACTOR_KEY` is unset or shorter than `minLength`, so lines carry no `actor`                                                                                                                       |
| `monitoring.enabled`               | info  | `provider`                                                                                               | `src/lib/monitoring/server.ts`                    | At startup: `error` lines are forwarded to Sentry                                                                                                                                                                 |
| `monitoring.init_failed`           | warn  | `error`                                                                                                  | `src/lib/monitoring/server.ts`                    | At startup: Sentry failed to start; the app runs without it                                                                                                                                                       |
| `proxy.api_base_url_missing`       | error | `error`                                                                                                  | `src/app/api/proxy/[...path]/route.ts`            | No backend URL is configured in production, or the configured one uses plain `http` to a host that is not private (ADR-0068); every proxied request answers 500, and token refresh and logout fail soft at `warn` |
| `proxy.cross_origin`               | warn  | `path`, `method`                                                                                         | `src/app/api/proxy/[...path]/route.ts`            | A state-changing request from another origin, refused with 403 (ADR-0056)                                                                                                                                         |
| `proxy.error_body_dropped`         | info  | `path`, `status`, `reason`                                                                               | `src/app/api/proxy/[...path]/route.ts`            | A backend error body that was not JSON, or too large, was dropped; never logged itself (ADR-0034)                                                                                                                 |
| `proxy.invalid_path`               | warn  | `path`, `method`                                                                                         | `src/app/api/proxy/[...path]/route.ts`            | A path that could leave the API base, refused with 400                                                                                                                                                            |
| `proxy.refresh_unavailable`        | warn  | `path`, `method`                                                                                         | `src/app/api/proxy/[...path]/route.ts`            | A 401 the refresh could not answer; 502, with both cookies kept                                                                                                                                                   |
| `proxy.refreshed`                  | info  | `path`                                                                                                   | `src/app/api/proxy/[...path]/route.ts`            | An expired access token was refreshed and the request retried                                                                                                                                                     |
| `proxy.request_too_large`          | warn  | `path`, `method`, `maxBytes`                                                                             | `src/app/api/proxy/[...path]/route.ts`            | A request body over the backend's limit, refused with 413 (ADR-0055)                                                                                                                                              |
| `proxy.session.cleared`            | info  | `path`                                                                                                   | `src/app/api/proxy/[...path]/route.ts`            | A 401 the refresh could not rescue; both cookies cleared                                                                                                                                                          |
| `proxy.session.issued`             | info  | `path`                                                                                                   | `src/app/api/proxy/[...path]/route.ts`            | A sign-in, registration, organization switch or refresh issued a session. Its `actor` is the issued session's                                                                                                     |
| `proxy.session.kept`               | info  | `path`                                                                                                   | `src/app/api/proxy/[...path]/route.ts`            | A session-ending 401 on a request from another site; both cookies kept (ADR-0056)                                                                                                                                 |
| `proxy.session.unusable_token`     | error | `path`, `status`                                                                                         | `src/app/api/proxy/[...path]/route.ts`            | The backend reported a session but sent no usable token; 502, both cookies cleared                                                                                                                                |
| `proxy.sign_in.failed`             | warn  | `status`                                                                                                 | `src/app/api/proxy/[...path]/route.ts`            | A sign-in refused: 401 for the credentials, 429 for the rate limiter. Nothing the user typed is logged                                                                                                            |
| `proxy.unauthenticated`            | warn  | `path`, `method`                                                                                         | `src/app/api/proxy/[...path]/route.ts`            | A protected path with no session cookie, refused with 401                                                                                                                                                         |
| `proxy.upstream_error`             | warn  | `path`, `method`, `status`                                                                               | `src/app/api/proxy/[...path]/route.ts`            | The backend answered 5xx, passed through. The backend reports it under the same `requestId`                                                                                                                       |
| `proxy.upstream_unreachable`       | error | `path`, `method`, `error`                                                                                | `src/app/api/proxy/[...path]/route.ts`            | The backend could not be reached; 502                                                                                                                                                                             |
| `server.request_error`             | error | `error`, `digest`, `method`, `path`, `routePath`, `routeType`                                            | `src/lib/monitoring/server.ts`                    | Next caught an error: a page render, a route handler, a server action. No header is logged                                                                                                                        |
| `telemetry.suppressed`             | warn  | `event`, `dropped`                                                                                       | `src/lib/telemetry-intake.ts`                     | A browser report route passed its per-minute budget; `dropped` reports went unlogged                                                                                                                              |
| `web-vital`                        | info  | `metric`, `value`, `rating`, `id`, `navigationType`, `path`                                              | `src/app/api/observability/web-vitals/route.ts`   | A Web Vital the browser measured. Every field is the browser's                                                                                                                                                    |

## The actor

`actor` says which session a request carried, without saying who the user is: HMAC-SHA256 of the
session token's `id` claim under `LOG_ACTOR_KEY`, cut to 16 hex characters. It never holds the
email or the id. Kit `security-logging`, D-03.

- **Keyed, because the ids are not secret.** Any member of an organization can list its members'
  ids with their emails (`GET /organizations/{id}/members`). A plain hash of an id would identify
  the user to anyone who can also read the logs. With the key, only whoever holds it and the
  database can, which is the investigation path.
- **Only where something checks the token** (D-05). The proxy forwards the token on a protected
  path, and the backend's line with the same `requestId` shows whether it accepted it. Where
  nothing checks it there is no actor: the three browser-report routes, which never show the
  token to the backend, and the proxy's public paths, whose operations ignore it, until the
  backend issues a session there. Otherwise anyone who knows a user's id could write lines in
  that user's name with no record to disprove them.
- **It is claimed, not verified, even so.** This server does not check the token's signature. A
  forged cookie names whoever it says on the lines written before the backend refuses it, and the
  proxy's refusals before it forwards anything (`proxy.cross_origin`, `proxy.invalid_path`,
  `proxy.request_too_large`) reach the backend not at all. Read an actor together with the
  backend's line for the same `requestId`.
- **It is read as Next reads the cookie.** The last duplicate wins and the value is
  percent-decoded, as for the token the proxy forwards; a parser that disagreed would let a caller
  send a forged token before their own, or strip their actor with one encoded character.
- **A request that issues a session switches to it**, from `proxy.session.issued` on, so a
  sign-in names the user who signed in.
- **Without a key there is no actor.** `LOG_ACTOR_KEY` unset or shorter than 32 characters: no
  line carries one, `logging.actor_key_missing` is written once at startup, and no request fails.
- **Rotating the key changes every actor.** Lines before and after cannot be joined by actor; they
  still join by time and `requestId`.
- **It is still personal data.** Linkable by design, so it is pseudonymous, not anonymous.

## The request id

`requestId` is a UUID the proxy, `/api/auth/logout` and `/api/auth/revive` mint for each request.
Every call they make to the backend sends it as `x-request-id`, and the backend writes it on its
own lines and echoes it on the response (lakira-backend ADR-0080). Kit `security-logging`, D-04.

- A browser's own `x-request-id` is never forwarded; the id is always this server's.
- A request, its refresh and its retry share one id. A refresh shared by concurrent requests
  carries the first request's id.
- The browser reads the echoed id off a failed response and sends it in its error report, so a
  `client.error` line names the request that failed.

## Redaction

Every field is redacted before it is written, at every level (ADR-0027): a key that looks
sensitive (`authorization`, `cookie`, `token`, `password`, and the rest of `SENSITIVE_KEY_PATTERN`)
becomes `[REDACTED]`, every string loses addresses, bearer values, token shapes and `?key=value`
queries, and a `path` or `url` loses its query string. No string is logged past 4,096 characters.
The server's own `console.error` output is scrubbed too (ADR-0029). None of this is a guarantee:
log identifiers, never user input.

## Where the logs go

| Level       | Where                                                                              |
| ----------- | ---------------------------------------------------------------------------------- |
| every level | The process's stdout, one JSON object per line                                     |
| `error`     | Also Sentry, when `SENTRY_DSN` is set (ADR-0024), `actor` and `requestId` included |

Nothing ships `info` and `warn` off the host yet (ASVS 16.4.3): there is no deployment to ship from.
That waits on the deploy, #194, which will read stdout with a log drain, or register a `LogSink`
with `setLogSink` (`src/lib/logger.ts`). Kit `security-logging`, D-02.

## Adding an event

1. Name it `<area>.<what happened>`, as a string literal or an exported `UPPER_SNAKE` constant;
   the test resolves either, and fails on anything else.
2. Add its row above, in order. The test fails until the row and the call agree.
3. Log identifiers and statuses. If a field comes from the browser, say so in its row.

The test reads source text, so a call through an alias (`const warn = logger.warn`) escapes it.
Call `logger.<level>` directly.
