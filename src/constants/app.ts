/**
 * Application identity — the single place this app is named.
 *
 * `scripts/bootstrap-fork.sh` rewrites these values when a fork is renamed, so
 * prefer importing from here over writing a brand string inline.
 *
 * One brand string lives outside this module and cannot import it:
 * `package.json` `"name"`. The fork script keeps both in sync. If you edit a
 * value here by hand, edit it there too.
 */

/** Display name, used in metadata titles and visible chrome. */
export const APP_NAME = "Lakira";

/** One-line product description, used as the default meta description. */
export const APP_DESCRIPTION =
  "Track and monitor your progress seamlessly. Set goals, view trends, and stay motivated!";

/** Separator between a page title and {@link APP_NAME}, via the Metadata title template. */
export const TITLE_SEPARATOR = "·";

/**
 * Name of the httpOnly session cookie.
 *
 * The `__Host-` prefix makes the browser refuse the cookie unless it is
 * `Secure`, has `Path=/` and no `Domain`, so a sibling subdomain cannot plant
 * one under this name (ADR-0062, S-14 of the 2026-11-28 audit).
 *
 * Renaming this signs out every existing session exactly once, because the
 * browser still holds the old cookie under the old name and nothing reads it.
 */
export const SESSION_COOKIE_NAME = "__Host-lakira_token";

/**
 * Attributes for the session cookie.
 *
 * Every route that sets *or clears* the cookie must use these. A clear that
 * omits an attribute the setter used can leave the cookie in place, which is
 * how a "logged out" session stays live.
 *
 * `secure: true` is unconditional and deliberate — the cookie will not be set
 * over plain HTTP, including localhost. Work around that in development with
 * the documented setup rather than by weakening the flag.
 */
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: true,
  path: "/",
} as const;

/**
 * Lifetime of the session cookie, in seconds.
 *
 * The access token inside it expires far sooner — the backend issues 15-minute
 * tokens — so this is *not* how long a session is usable. It is how long the
 * browser keeps presenting the cookie, which must outlive the token so the
 * refresh flow has something to work with. Expiry is decided by the token's
 * `exp` claim, checked in `src/proxy.ts`.
 *
 * Matched to the longest a backend session lasts, 30 days from its sign-in
 * (lakira-backend #468): once the session is over, a stored access token is
 * worthless.
 */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

/**
 * Name of the httpOnly refresh cookie on this origin.
 *
 * The backend issues it as {@link BACKEND_REFRESH_COOKIE_NAME}, scoped to
 * `Path=/api/v1/auth/refresh` — *its* path, not one that exists on this
 * origin. Forwarding that verbatim would store a cookie the browser never sends
 * back, so `src/lib/auth-refresh.ts` re-issues it under this name, scoped to
 * {@link REFRESH_COOKIE_PATH}.
 *
 * `__Secure-` rather than `__Host-`: `__Host-` demands `Path=/`, which would
 * send the refresh token with every page navigation (ADR-0062).
 */
export const REFRESH_COOKIE_NAME = "__Secure-lakira_refresh";

/**
 * Name of the refresh cookie between this server and the backend: what the
 * backend's `Set-Cookie` carries and what its refresh and logout endpoints read
 * (`docs/reference/api/lakira-backend-openapi.json`). It is part of the API
 * contract and never reaches the browser under this name.
 */
export const BACKEND_REFRESH_COOKIE_NAME = "lakira_refresh";

/**
 * The session cookies' names before ADR-0062, with the path each was set on.
 * `src/proxy.ts` expires them on any page request that still carries the old
 * session cookie.
 *
 * Remove this, and its use in `src/proxy.ts`, once the first deploy (#194) is
 * more than 30 days old: by then every old cookie has expired on its own.
 */
export const LEGACY_SESSION_COOKIES = [
  { name: "lakira_token", path: "/" },
  { name: "lakira_refresh", path: "/api" },
] as const;

/**
 * Path the refresh cookie is scoped to on this origin.
 *
 * `/api` rather than `/api/auth`: the proxy at `/api/proxy/[...path]` is what
 * redeems the token when an upstream call returns 401, and a cookie scoped to
 * `/api/auth` is never sent there. Narrower than `/` so page navigations do not
 * carry it.
 */
export const REFRESH_COOKIE_PATH = "/api";

/**
 * How long the browser keeps the refresh cookie, in seconds: 30 days, the longest
 * a backend session lasts. The backend ends one sooner when it goes 14 days
 * unused (lakira-backend #468). A cookie kept past either limit is refused at its
 * next refresh, which clears both cookies.
 */
export const REFRESH_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

/**
 * localStorage key for the persisted theme. Returning users already have it
 * stored, so changing it silently resets every saved choice.
 */
export const THEME_STORAGE_KEY = "lakira.theme";
