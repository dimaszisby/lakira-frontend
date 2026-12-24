# Data classification

**Purpose:** what data the frontend handles, how sensitive each kind is, where it is held and for
how long, so a change that stores something new can be checked against it.
**Owner:** whoever changes where the frontend keeps data; a new store, cookie or log field
updates the table in the same pull request.
**Origin:** issue #271; security audit 2026-11-28, finding S-33.

## Scope

The backend, `lakira-backend`, holds every record of truth: accounts, organizations, metrics,
logs and sessions. Their classification and retention are the backend's to state. This page
covers only what the frontend itself receives, holds or writes: in the browser, in the Next.js
server, and in what that server sends to logs and monitoring.

## Sensitivity levels

| Level    | Meaning                                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------- |
| Secret   | Grants access on its own. Never stored by the frontend beyond its cookie, and never in a log line in production. |
| Personal | About an identifiable person. Shown only to that person and their organization.                                  |
| Internal | About how the app runs. Not secret, but not published either.                                                    |
| Public   | No harm if disclosed.                                                                                            |

## What the frontend handles

| Data                                                                                      | Level    | Where it is held                                                                                                  | How long                                                                                                                                                              | Source                                                                                                 |
| ----------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Access token                                                                              | Secret   | `__Host-lakira_token` cookie: `httpOnly`, `Secure`, path `/`                                                      | 30 days at most (`SESSION_MAX_AGE_SECONDS`); cleared on sign-out or a failed refresh                                                                                  | `src/constants/app.ts`, `src/lib/auth-refresh.ts`, ADR-0062                                            |
| Refresh token                                                                             | Secret   | `__Secure-lakira_refresh` cookie: `httpOnly`, `Secure`, path `/api`                                               | 30 days at most (`REFRESH_MAX_AGE_SECONDS`), rotated on each refresh and organization switch; cleared as above                                                        | `src/constants/app.ts`, ADR-0066                                                                       |
| Password, on sign-in, registration, password change and ending a session                  | Secret   | Form state in the browser, then the request body, which the proxy forwards unread                                 | The request only; never stored, and never logged in production. In development, `withApiErrorHandling` prints a failed request, body included, to the browser console | `src/app/api/proxy/[...path]/route.ts`, ADR-0055, ADR-0027, `src/services/api/withApiErrorHandling.ts` |
| Profile: name, email, role, organization memberships                                      | Personal | TanStack Query cache in the browser's memory, and its copy in the `userAtom` Jotai atom; the server-rendered page | Until sign-out (`qc.clear()` and `setUser(null)`), a reload, or 10 minutes unused (the profile query's `gcTime`)                                                      | `src/features/auth/hooks/profile.query.ts`, `src/features/auth/hooks/logout.mutation.ts`               |
| The user's sessions: each browser's `User-Agent`, and when it signed in and was last used | Personal | The same cache, without the atom's copy                                                                           | Until sign-out, a reload, or 5 minutes unused                                                                                                                         |
| Metrics, logs and dashboard figures the user entered                                      | Personal | The same cache; server-rendered pages                                                                             | Until sign-out, a reload, or 5 minutes unused                                                                                                                         | `src/features/*/`, `docs/explanation/architecture/data-access-and-caching.md`                          |
| Rendered pages and their server-component payloads                                        | Personal | Next's client router cache and the browser's back-forward cache, in memory                                        | Until sign-out or a reload; a page restored from the back-forward cache reloads                                                                                       | ADR-0065                                                                                               |
| Theme choice                                                                              | Public   | `localStorage` (`lakira.theme`)                                                                                   | Until the user clears site data. A `metricCategoriesMode` key may remain from an earlier version; nothing writes it now                                               | `src/constants/app.ts`, `src/app/global-error.tsx`                                                     |
| Server log lines                                                                          | Internal | The server's stdout, collected by the host                                                                        | Set by the host's log retention, not yet decided (#194)                                                                                                               | ADR-0027, ADR-0029, ADR-0063, ADR-0064                                                                 |
| Error reports                                                                             | Internal | Sentry, only when the deployment sets `SENTRY_DSN`; server side only                                              | Set by the Sentry project's retention                                                                                                                                 | `src/lib/monitoring/server.ts`, ADR-0024                                                               |

## Rules that already protect it

- **Tokens never reach page script.** Both cookies are `httpOnly`, and the proxy attaches the
  bearer token on the server (ADR-0025). The proxy sends the backend only the cookie an operation
  takes (ADR-0066).
- **Nothing personal goes in `localStorage`, `sessionStorage` or a `NEXT_PUBLIC_*` variable.**
  Only the theme choice is stored in the browser (`.claude/rules/environment.md`).
- **Logs are scrubbed before any sink sees them** (ADR-0027), as is whatever the server prints
  with `console.error` (ADR-0029). A log line names the actor by a keyed hash, not by its id or
  email (ADR-0063).
- **Sentry collects nothing by default.** User info, cookies, headers, bodies, query strings and
  stack-frame variables are off, and the same scrubber runs on every event
  (`src/lib/monitoring/server.ts`).
- **Nothing signed in is stored by a cache.** Pages and every proxy response send
  `private, no-store` (ADR-0059), and a page restored from the back-forward cache reloads
  (ADR-0065).
- **Cookies from before the `__Host-` and `__Secure-` names** (`lakira_token`, `lakira_refresh`)
  are expired by `src/proxy.ts` whenever a browser still sends one (`LEGACY_SESSION_COOKIES`,
  ADR-0062).

## Open

- **Log and error-report retention** are set by the deployment, which does not exist yet (#194).
  When it does, its retention goes in the table above.
- **The backend's classification** of the records it holds is its own; this page does not
  restate it.

## Related

- [`SECURITY.md`](../../SECURITY.md)
- [`docs/reference/known-gaps.md`](../reference/known-gaps.md)
- [Decision records](./decisions/)
