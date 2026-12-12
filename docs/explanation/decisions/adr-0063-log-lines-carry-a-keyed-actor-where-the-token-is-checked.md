# ADR-0063 - Log lines carry a keyed actor, where the token is checked

- **Status:** Proposed
- **Date:** 2026-12-12
- **Related:** extends ADR-0027 (log entries are scrubbed in the logger) and ADR-0024 (Sentry on
  the server only); ADR-0064 adds the request id beside it
- **Origin:** kit [`security-logging`](../../internal/initiatives/security-logging/README.md),
  D-03 and D-05; issue #270; security audit 2026-11-28, S-24 (ASVS 5.0.0 16.2.1)

---

## Context

No log line said who acted, so nothing tied a line to a session (ASVS 16.2.1). The session's
access token names its user by `id`, a random UUID, and by `email`. Neither may go in a log as it
is.

The ids are not secret. `GET /organizations/{id}/members` returns every member's `userId` with
their `email` and `username`, to any member of the organization. A plain hash of an id therefore
identifies the user to anyone who can read the logs and is a member of that user's organization.

This server does not verify the token's signature; the backend does. An actor read from the
cookie is the user the token claims to be, and only a request whose token the backend checks
leaves a second record to confirm it.

## Decision

**The actor is keyed.** `actor` is HMAC-SHA256 of the token's `id` claim under `LOG_ACTOR_KEY`, a
server-only secret of at least 32 characters, cut to 16 hex characters. It never holds the email
or the id. Without a valid key no line carries an actor, `logging.actor_key_missing` is written
once at startup, and no request fails.

**It is carried by a request context.** `src/lib/log-context.ts` keeps an `AsyncLocalStorage`,
shared through a `globalThis` slot so every bundled copy of the module uses one store. Every route
handler under `src/app/api` is exported through `withLogContext`, which reads the session cookie
and runs the handler in the context, so code it awaits, the refresh code included, logs under it.
`src/lib/logger.ts` reads the slot and imports nothing from `node:`. A call cannot set `actor`:
the logger drops one a call passes.

**The cookie is read as Next reads it.** The last duplicate wins and the value is percent-decoded,
as for the token the proxy forwards. A parser that disagreed would let a caller send a forged
token before their own, which the backend then accepts, or strip their actor with one encoded
character. A test compares the two parsers on such headers.

**Only where something checks the token.** The proxy's protected paths, `/api/auth/logout`,
`/api/auth/revive` and `server.request_error` carry the actor. The three browser-report routes
never show the token to the backend and carry none. The proxy's public paths forward it to
operations that ignore it, so they carry none until the backend issues a session; from
`proxy.session.issued` on, the actor is the issued token's.

## Options considered

- **An unkeyed SHA-256 of the id.** No configuration, but linkable by any organization member who
  can read the logs. Chosen first on 2026-12-11 without the members finding, then dropped.
- **A key generated per process.** No configuration and unlinkable by anyone, but the actor
  changes on every restart and differs between instances, and nobody can map it back to a user.
- **The raw id.** A direct identifier.
- **Passing `actor` at each call site.** 32 events, and the refresh code is shared by three
  callers; one missed site is a line without an actor, silently.
- **An actor on every surface, documented.** More correlation, but a forged `client.error` line
  would reach Sentry under a real user's actor with nothing to disprove it.

## Consequences

- `LOG_ACTOR_KEY` must be provisioned in each environment with the deploy (#194). Rotating it
  changes every actor, so lines across a rotation join by time and request id only.
- The field is pseudonymous personal data: whoever holds the key and the database can link it,
  which is the investigation path. It reaches Sentry on `error` lines.
- Lines written before the proxy forwards anything (a refused cross-origin request, an invalid
  path, a body over the limit) carry a claimed actor with no backend record.
- A browser crash report carries no actor. Its `requestId`, the id of the call that failed, joins
  the proxy's line for that call, which does.

## References

- `docs/reference/log-events.md`, "The actor".
- `src/lib/log-context.ts`, `src/lib/logger.ts`, `src/lib/env.ts` (`getLogActorKey`).
- `src/__tests__/route-handlers-log-context.test.ts`, `src/lib/__tests__/log-context.test.ts`.
