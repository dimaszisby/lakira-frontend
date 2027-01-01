type Primitive = string | number | boolean | null | undefined;
type QueryValue = Primitive | QueryValue[] | { [key: string]: QueryValue };
export type QueryParams = Record<string, QueryValue>;

const BOOLEAN_MAP: Record<string, string> = {
  true: "true",
  false: "false",
};

const isObject = (value: QueryValue): value is { [key: string]: QueryValue } =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const serialize = (key: string, value: QueryValue, entries: Array<[string, string]>): void => {
  if (value === undefined || value === null) return;

  if (Array.isArray(value)) {
    value.forEach((item) => serialize(`${key}[]`, item, entries));
    return;
  }

  if (isObject(value)) {
    Object.keys(value)
      .sort()
      .forEach((childKey) => {
        serialize(`${key}[${childKey}]`, value[childKey], entries);
      });
    return;
  }

  const stringValue = typeof value === "boolean" ? BOOLEAN_MAP[String(value)] : String(value);
  entries.push([key, stringValue]);
};

export const buildPath = (basePath: string, query?: QueryParams): string => {
  if (!query) return basePath;

  const entries: Array<[string, string]> = [];

  Object.keys(query)
    .sort()
    .forEach((key) => {
      serialize(key, query[key], entries);
    });

  if (!entries.length) return basePath;

  const queryString = entries
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");

  return `${basePath}${basePath.includes("?") ? "&" : "?"}${queryString}`;
};

// Parsed as a browser would, against a placeholder origin (#226). A backslash reads as a slash
// and a tab or newline is stripped, so `/\evil.test` and `/<tab>/evil.test` leave the origin
// just as `//evil.test` does; a prefix test cannot see that.
//
// What is returned is the parsed form, not the input. Dot segments are resolved, so
// `/.//evil.test` becomes `//evil.test`, which is refused here instead of by whichever caller
// parses it next; the revive route keeps only the path and would have sent it off-site. And
// characters a `Location` header cannot hold are percent-encoded, so `redirect()` on the sign-in
// pages cannot throw on them.
const RETURN_URL_BASE = "http://return-url.invalid";

const resolveReturnUrl = (returnUrl?: string | null): string | undefined => {
  if (!returnUrl?.startsWith("/")) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(returnUrl, RETURN_URL_BASE);
  } catch {
    return undefined;
  }
  if (parsed.origin !== RETURN_URL_BASE || parsed.pathname.startsWith("//")) return undefined;
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
};

/**
 * The flag `/login` reads to say a sign-out just happened. A full document load
 * drops the toast that used to say so (S-19), so the page that loads says it.
 * It carries no data.
 */
export const SIGNED_OUT_PARAM = "signedOut";

/** The flag `/login` reads to say that the user is no longer in the organization (ADR-0091). */
export const MEMBERSHIP_ENDED_PARAM = "membershipEnded";

/**
 * The flag `/organization` reads to say that "Leave" did nothing: another organization was open by
 * then, so the page was loaded again (#428).
 */
export const NOT_LEFT_PARAM = "notLeft";

export const authRoutes = {
  /** Where sign-out lands, as a full document load (ADR-0020, S-19). */
  signedOut: () => buildPath("/login", { [SIGNED_OUT_PARAM]: "1" }),
  /** The sign-in form, for someone whose organization no longer has them in it. */
  membershipEnded: () => buildPath("/login", { [MEMBERSHIP_ENDED_PARAM]: "1" }),
  login: (returnUrl?: string | null) => {
    const safeReturnUrl = resolveReturnUrl(returnUrl);
    return buildPath("/login", safeReturnUrl ? { returnUrl: safeReturnUrl } : undefined);
  },
  register: (returnUrl?: string | null) => {
    const safeReturnUrl = resolveReturnUrl(returnUrl);
    return buildPath("/register", safeReturnUrl ? { returnUrl: safeReturnUrl } : undefined);
  },
  account: () => "/account",
  organization: () => "/organization",
  /** The same page, for the organization that is open now, after a leave that was refused for it. */
  notLeft: () => buildPath("/organization", { [NOT_LEFT_PARAM]: "1" }),
  afterAuth: (returnUrl?: string | null) => resolveReturnUrl(returnUrl) ?? "/dashboard",
  /**
   * Redeem the refresh cookie into a new session, then continue to `returnUrl`.
   * A route handler, not a page: it must be reached by a full navigation.
   */
  revive: (returnUrl?: string | null) => {
    const safeReturnUrl = resolveReturnUrl(returnUrl);
    return buildPath("/api/auth/revive", safeReturnUrl ? { returnUrl: safeReturnUrl } : undefined);
  },
  forgotPassword: () => "/forgot-password",
  // Token is carried in the query string because it arrives from an emailed
  // link. It is single-use and short-lived; the backend rejects a spent one.
  resetPassword: (token?: string | null) =>
    buildPath("/reset-password", token ? { token } : undefined),
  verifyEmail: (token?: string | null) => buildPath("/verify-email", token ? { token } : undefined),
  confirmEmailChange: (token?: string | null) =>
    buildPath("/confirm-email-change", token ? { token } : undefined),
};

/**
 * The dynamic-segment value that means "create" rather than an existing record.
 *
 * `…/new` and `…/:id` are served by the same route wherever both open in a
 * modal, because a parallel slot cannot hold two interceptors that match the
 * same segment. See `metrics/[metricId]/logs/[logId]/page.tsx` for the full
 * explanation; `metric-categories/[categoryId]/metrics/[metricId]/page.tsx`
 * carries the same arrangement for the same reason.
 */
export const NEW_RECORD_SEGMENT = "new";

export const metricRoutes = {
  list: (params?: QueryParams) => buildPath("/metrics", params),
  detail: (metricId: string) => `/metrics/${metricId}`,
  overview: (metricId: string, params?: QueryParams) => buildPath(`/metrics/${metricId}`, params),
  logs: (metricId: string, params?: QueryParams) => buildPath(`/metrics/${metricId}/logs`, params),
  settings: (metricId: string, params?: QueryParams) =>
    buildPath(`/metrics/${metricId}/settings`, params),
  modal: {
    new: () => "/metrics/new",
    edit: (metricId: string) => `/metrics/${metricId}/edit`,
    log: (metricId: string, logId?: string) =>
      `/metrics/${metricId}/logs/${logId ?? NEW_RECORD_SEGMENT}`,
  },
};

export const metricCategoryRoutes = {
  list: (params?: QueryParams) => buildPath("/metric-categories", params),
  detail: (categoryId: string, params?: QueryParams) =>
    buildPath(`/metric-categories/${categoryId}`, params),
  modal: {
    new: () => "/metric-categories/new",
    edit: (categoryId: string) => `/metric-categories/${categoryId}/edit`,
    /** Edits a metric of the category over its page, or adds one to it without a `metricId`. */
    metric: (categoryId: string, metricId?: string) =>
      `/metric-categories/${categoryId}/metrics/${metricId ?? NEW_RECORD_SEGMENT}`,
  },
};

/**
 * The page a dialog belongs to, from the dialog's own address: the list for a new record, and the
 * record's page for an edit. The address is enough, so no dialog has to name its page (ADR-0082).
 */
export const dialogPage = (pathname: string): string =>
  pathname
    .slice(0, pathname.lastIndexOf("/"))
    // A category's metrics are listed on its own page and have none of their own.
    .replace(/^(\/metric-categories\/[^/]+)\/metrics$/, "$1");

/** Whether an address is that of a page, or lies below it: a page under it, or its dialog. */
export const isWithin = (pathname: string, page: string): boolean =>
  pathname === page || pathname.startsWith(`${page}/`);

export const dashboardRoute = (params?: QueryParams) => buildPath("/dashboard", params);

export type AuthRoutes = typeof authRoutes;
export type MetricRoutes = typeof metricRoutes;
export type MetricCategoryRoutes = typeof metricCategoryRoutes;
