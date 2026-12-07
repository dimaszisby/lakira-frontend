/**
 * Whether a state-changing request came from a page on another origin (ADR-0056).
 *
 * Only POST, PUT, PATCH and DELETE are judged; a safe method changes nothing and
 * is never refused here. The browser decides, in this order:
 *
 * 1. `Sec-Fetch-Site`, when it is sent. `same-origin` and `none` (the user's own
 *    action, such as a typed address) pass; `same-site`, `cross-site` and anything
 *    else are refused. `same-site` is refused on purpose: a sibling subdomain is
 *    another origin.
 * 2. Otherwise `Origin`, which passes only when its host is the request's own
 *    `Host`. `null`, a value that does not parse, or another host is refused.
 *    `Host` is compared rather than the configured public origin, which differs
 *    from the address a local or CI run is reached on; `X-Forwarded-Host` is not
 *    read, since a client can supply it.
 * 3. Neither header: passed. Every browser sends one of the two on these methods,
 *    so this is a client such as curl or a test runner, which carries no one
 *    else's cookies.
 */
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const SAME_ORIGIN_SITES = new Set(["same-origin", "none"]);

const originHost = (origin: string): string | null => {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
};

/**
 * Whether the browser says this request, of any method, came from a page on
 * another origin (`Sec-Fetch-Site` other than `same-origin` or `none`). False
 * when the header is absent. Such a request never carries the `SameSite=Strict`
 * refresh cookie, so a refresh that fails on it says nothing about the session,
 * and the proxy keeps both cookies (ADR-0056).
 */
export const isFromAnotherSite = (headers: Headers): boolean => {
  const site = headers.get("sec-fetch-site");
  return site !== null && !SAME_ORIGIN_SITES.has(site);
};

/** The body both routes answer a refused request with, as a 403. */
export const CROSS_ORIGIN_BODY = {
  error: "Cross-origin request refused",
  code: "CROSS_ORIGIN",
} as const;

export const isCrossOriginUnsafeRequest = (method: string, headers: Headers): boolean => {
  if (!UNSAFE_METHODS.has(method.toUpperCase())) return false;

  if (headers.has("sec-fetch-site")) return isFromAnotherSite(headers);

  const origin = headers.get("origin");
  if (origin === null) return false;

  const host = headers.get("host");
  return host === null || originHost(origin) !== host.toLowerCase();
};
