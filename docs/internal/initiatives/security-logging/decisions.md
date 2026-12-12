# Security logging - Decisions

## D-01 - Log lines carry an unkeyed hash of the user id, held in a request context

- **Status:** Superseded by D-03
- **Date:** 2026-12-11

**Context.** ASVS 16.2.1 asks that a log line say who acted. The session's access token names the
user by `id` (a random UUID) and `email`. Neither belongs in a log as it is.

**Decision.** `actor` is the first 16 hex characters of SHA-256 over the token's `id`, unkeyed.
It is set once per request, from the session cookie, in an `AsyncLocalStorage` context that
`log()` reads, so every line of the request carries it, including the refresh code's.

**Options considered.**

- A keyed HMAC: unlinkable without the key, but a new secret to provision in every environment
  before #194 exists, and a fallback for when it is missing. The owner chose unkeyed on
  2026-12-11.
- The raw id: joinable with the backend directly, but the issue asks for a value that is not
  personal data.
- Passing `actor` at each call site: 32 events, and the refresh code is shared by three callers
  that would each have to pass it on. One missed site is a line without an actor, silently.

**Consequences.** Anyone holding the user ids can link a line to its user, which is also what an
investigation needs. The actor is the one the token claims; the proxy does not verify the
signature.

## D-02 - Shipping `info` and `warn` waits on the deploy

- **Status:** Proposed
- **Date:** 2026-12-11

**Context.** ASVS 16.4.3 asks for logs shipped off the host. `error` lines already reach Sentry
when `SENTRY_DSN` is set (ADR-0024); the rest go to stdout. There is no deployment yet (#194).

**Decision.** This kit ships nothing. The reference page says where each level goes today, and
that a log drain reading stdout, or a `LogSink` registered with `setLogSink`, is how #194 will
ship the rest.

**Options considered.** Writing a sink for a vendor now: it would choose a destination before the
deployment that decides it, and add a dependency nothing runs.

**Consequences.** 16.4.3 stays Partial until #194 ships a drain.

## D-03 - The actor is a keyed HMAC of the user id, held in a request context

> **Promoted to [ADR-0063](../../../explanation/decisions/adr-0063-log-lines-carry-a-keyed-actor-where-the-token-is-checked.md)** in the flat registry.
> That record is the durable copy; this entry is the original log.

- **Status:** Proposed
- **Date:** 2026-12-12

**Context.** D-01 rested on the user ids being hard to come by. They are not:
`GET /organizations/{id}/members` returns every member's `userId` with their `email` and
`username`, to any member of the organization. With an unkeyed hash, anyone holding a log excerpt
and one membership maps every actor of that organization to an email. The owner was asked again
with that finding on 2026-12-12.

**Decision.** `actor` is HMAC-SHA256 of the token's `id` under `LOG_ACTOR_KEY`, a server-only
secret of at least 32 characters, cut to 16 hex characters. Without a valid key, lines carry no
`actor` and one `logging.actor_key_missing` warning is written at startup; no request fails. It is
carried as D-01 carried it: an `AsyncLocalStorage` context that every route handler under
`src/app/api` runs in, read by `log()`, which writes it after the call's own fields. The proxy
switches it to the issued token's actor when it issues a session. `server.request_error` derives
it from the request's cookie header.

**Options considered.**

- Unkeyed SHA-256 (D-01): no configuration, but linkable by any tenant member with log access.
- A key generated per process at startup: no configuration and unlinkable by anyone, but the actor
  changes on every restart and differs between instances, and nobody, investigators included, can
  map it back to a user.
- The raw id: a direct identifier.

**Consequences.** A secret to provision with #194, and rotating it breaks joins by actor across
the rotation. Without it the logs lose `actor` and nothing else. The field remains pseudonymous
personal data under GDPR: linkable, by design, for whoever holds the key and the database.

## D-04 - The proxy mints a request id and sends it to the backend

> **Promoted to [ADR-0064](../../../explanation/decisions/adr-0064-the-proxy-mints-the-request-id-it-sends-the-backend.md)** in the flat registry.
> That record is the durable copy; this entry is the original log.

- **Status:** Proposed
- **Date:** 2026-12-12

**Context.** The backend honours an incoming `x-request-id` matching `^[A-Za-z0-9._-]{1,64}$` and
writes it on every line of that request (lakira-backend ADR-0080). The proxy drops a browser-sent
`x-request-id` and sends none of its own, so the backend mints one this app reads only on a 5xx.
The frontend's lines and the backend's cannot be joined.

**Decision.** The proxy, `/api/auth/logout` and `/api/auth/revive` mint a UUID per request and
hold it in the log context beside `actor`. Every line they write carries it as `requestId`, and
every backend call they make sends it as `x-request-id`, the refresh call included. The backend
echoes it, so the browser's error reports carry the same id.

**Options considered.** Forwarding the browser's id: a caller would choose the id on both
services' lines, which the proxy refuses today for that reason. Reading the backend's id back
from each response: the lines written before the response, and the unreachable case, would have
none.

**Consequences.** A proxied request, its refresh and its retry share one id on the backend. A
refresh shared between concurrent requests carries the first caller's id.

## D-05 - An actor only where something checks the token

> **Promoted to [ADR-0063](../../../explanation/decisions/adr-0063-log-lines-carry-a-keyed-actor-where-the-token-is-checked.md)** in the flat registry.
> That record is the durable copy; this entry is the original log.

- **Status:** Proposed
- **Date:** 2026-12-12

**Context.** The code review found that D-03's mitigation for a claimed actor, the backend's line
for the same `requestId`, exists only where the token reaches the backend and is checked. The
three browser-report routes never send it, and the proxy's public paths forward it to operations
that ignore it. There, anyone who knows a user's id, which any member of that user's organization
can read, could write lines in that user's name, `client.error` lines to Sentry included, with no
record to disprove them. The owner chose on 2026-12-12.

**Decision.** No actor on `/api/observability/client-error`, `/api/observability/web-vitals` and
`/api/security/csp-report` (`withLogContext(handler, { actor: false })`), nor on the proxy's public
paths until the backend issues a session there (`clearActor()`, then `setActor` from the issued
token). Kept on the proxy's protected paths, `/api/auth/logout`, `/api/auth/revive` and
`server.request_error`. The review's other finding of this kind is fixed in code: the cookie is
read exactly as Next reads it (last duplicate wins, percent-decoded), so the actor is computed from
the token the proxy forwards.

**Options considered.**

- Keep the actor everywhere and document which surfaces cannot be disproved: more correlation,
  but forgeable `error` lines reach Sentry under a real user's actor.
- An actor only on protected proxy paths and issued sessions: the strictest, but revive, logout
  and render errors, whose cookies a real browser sent, would lose theirs.

**Consequences.** AC-2 narrows to the surfaces above. A browser crash report cannot be tied to a
session by actor; it still carries the `requestId` of the call that failed, which joins the
proxy's line for that call, and that line carries the actor.
