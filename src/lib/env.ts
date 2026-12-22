import { z } from "zod";

/**
 * Environment access for the whole app. Read variables from here, not from
 * `process.env` scattered through feature code.
 *
 * The module has two segments:
 *
 * - **Public** (`clientEnv`) — `NEXT_PUBLIC_*` only. Inlined into the client
 *   bundle at build time and readable by anyone who loads the page. It is
 *   published content, not configuration. Never add a secret here.
 * - **Server** (`getApiBaseUrl`) — read only inside route handlers, server
 *   components, and middleware. Calling it in the browser throws.
 *
 * Each variable is referenced as a **literal** `process.env.X`. Next.js
 * substitutes those literals at build time; a dynamic lookup like
 * `process.env[name]` is not substituted and resolves to `undefined`.
 *
 * ## Why parsing is lenient
 *
 * Every field is optional and nothing throws at module load. `npm run build`
 * runs in CI with no environment set at all, so a schema that threw here would
 * fail the build gate. Values that are genuinely required are enforced at the
 * point of use, where a missing value fails loudly against a real request
 * rather than silently becoming `undefined` in a URL.
 */

/* -------------------------------------------------------------------------- */
/* Public segment                                                             */
/* -------------------------------------------------------------------------- */

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

const ClientEnvSchema = z.object({
  NEXT_PUBLIC_API_BASE_URL: optionalText,
  NEXT_PUBLIC_APP_URL: optionalText,
  NEXT_PUBLIC_SITE_URL: optionalText,
  NEXT_PUBLIC_VERCEL_URL: optionalText,
  NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS: z
    .string()
    .optional()
    .transform((v) => v === "true"),
});

const clientParse = ClientEnvSchema.safeParse({
  NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_VERCEL_URL: process.env.NEXT_PUBLIC_VERCEL_URL,
  NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS: process.env.NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS,
});

if (!clientParse.success && process.env.NODE_ENV !== "production") {
  console.warn(
    "[env] Invalid NEXT_PUBLIC_* environment:",
    clientParse.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
  );
}

export const clientEnv = clientParse.success
  ? clientParse.data
  : {
      NEXT_PUBLIC_API_BASE_URL: undefined,
      NEXT_PUBLIC_APP_URL: undefined,
      NEXT_PUBLIC_SITE_URL: undefined,
      NEXT_PUBLIC_VERCEL_URL: undefined,
      NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS: false,
    };

/** Gates the "generate dummy data" affordances. */
export const isDummyActionsEnabled = clientEnv.NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS;

/* -------------------------------------------------------------------------- */
/* Origin resolution                                                          */
/* -------------------------------------------------------------------------- */

/** Prefix a bare host with a scheme so `new URL()` accepts it. */
export const normalizeOriginCandidate = (raw?: string | null): string | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("http://") || trimmed.startsWith("https://")
    ? trimmed
    : `https://${trimmed}`;
};

/**
 * This app's own public origin, for absolute URLs generated on the server.
 *
 * Candidate order is deliberate: explicit configuration first, then the two
 * values Vercel injects, then a local fallback. `VERCEL_URL`, `HOST` and `PORT`
 * are server-only and read as `undefined` in the browser, which is why this
 * must not be relied on client-side.
 */
export const resolveAppOrigin = (): string => {
  const configured =
    normalizeOriginCandidate(clientEnv.NEXT_PUBLIC_APP_URL) ??
    normalizeOriginCandidate(clientEnv.NEXT_PUBLIC_SITE_URL) ??
    normalizeOriginCandidate(clientEnv.NEXT_PUBLIC_VERCEL_URL) ??
    normalizeOriginCandidate(process.env.VERCEL_URL);

  if (configured) return configured.replace(/\/$/, "");

  const protocol = process.env.NODE_ENV === "production" ? "https" : "http";
  const host = (process.env.HOST ?? "localhost").replace(/\/$/, "");
  const portSegment = host.includes(":") ? "" : `:${process.env.PORT ?? "3000"}`;
  return `${protocol}://${host}${portSegment}`;
};

/* -------------------------------------------------------------------------- */
/* Server segment                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Backend API base URL for local development.
 *
 * Port 8001, not the backend's own default of 5000: on macOS, AirPlay Receiver
 * occupies 5000 and answers with 403 instead of refusing the connection, so the
 * clash presents as a broken API rather than a port conflict.
 *
 * This is the value `docs/tutorials/getting-started.md` and
 * `docs/how-to/development/run-against-a-local-backend.md` instruct you to start
 * the backend on, and both have been validated by running them verbatim. The
 * competing `:4000` that appeared in some reference prose is retired.
 */
export const DEV_API_BASE_URL = "http://localhost:8001/api/v1";

/** A dotted-quad IPv4 literal, as `URL` writes one. */
const IPV4_LITERAL = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** A full first hextet in `fc00::/7`, the IPv6 unique local range. */
const IPV6_UNIQUE_LOCAL = /^f[cd][0-9a-f]{2}:/;

const isPrivateIpv4 = (hostname: string): boolean => {
  const match = IPV4_LITERAL.exec(hostname);
  if (!match) return false;
  const [a, b] = [Number(match[1]), Number(match[2])];
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
};

/**
 * Whether the backend may be reached over plain `http` at this host (ADR-0068):
 * loopback, a private IP literal, `host.docker.internal`, or a single-label name
 * such as the backend's Compose service on the stack's private network
 * (ADR-0047). Takes `URL.hostname`, so an IPv6 literal arrives in brackets, and
 * a name may end in the dot of its fully qualified form (`backend.`).
 */
export const isPrivateHttpHost = (hostname: string): boolean => {
  const host = hostname
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^\[(.*)\]$/, "$1");
  if (!host) return false;
  if (host.includes(":")) return host === "::1" || IPV6_UNIQUE_LOCAL.test(host);
  if (IPV4_LITERAL.test(host)) return isPrivateIpv4(host);
  return !host.includes(".") || host.endsWith(".localhost") || host === "host.docker.internal";
};

/**
 * Throws when a production backend URL would carry the session over plain
 * `http` to a host that is not private (ADR-0068; audit finding S-22). A value
 * `URL` cannot parse is left to fail where it is used, as before.
 */
const assertTransportAllowed = (baseUrl: string, variable: string): void => {
  if (process.env.NODE_ENV !== "production") return;
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    return;
  }
  if (parsed.protocol === "http:" && !isPrivateHttpHost(parsed.hostname)) {
    throw new Error(
      `[env] ${variable} uses plain http to ${parsed.hostname}, which is not a private host. ` +
        "In production the backend is reached over https, or over http only to loopback, " +
        "a private IP address or a single-label host on the stack's network. " +
        "See docs/reference/configuration.md.",
    );
  }
};

/**
 * Backend API base URL. Server-only.
 *
 * Throws when nothing is configured in production rather than interpolating
 * `undefined` into a request URL, which is how `undefined/auth/login` used to
 * reach the network, and when the configured URL breaks the transport rule
 * ({@link isPrivateHttpHost}).
 */
export const getApiBaseUrl = (): string => {
  const fromApiUrl = normalizeOriginCandidate(process.env.API_URL);
  const configured = fromApiUrl ?? normalizeOriginCandidate(clientEnv.NEXT_PUBLIC_API_BASE_URL);

  if (configured) {
    const baseUrl = configured.replace(/\/$/, "");
    assertTransportAllowed(baseUrl, fromApiUrl ? "API_URL" : "NEXT_PUBLIC_API_BASE_URL");
    return baseUrl;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "[env] API_URL is not set. The backend base URL has no safe default in " +
        "production. Set API_URL (and NEXT_PUBLIC_API_BASE_URL to the same value) " +
        "in the deployment environment. See docs/reference/configuration.md.",
    );
  }

  return DEV_API_BASE_URL;
};

/**
 * This server's own origin on loopback, for its calls to its own `/api/proxy`.
 * Server-only.
 *
 * Not {@link resolveAppOrigin}: behind the reverse proxy (ADR-0047) the public
 * origin sends the call out of the container and back through that proxy, which
 * writes this server's address over the browser's, and a build whose public
 * origin is not this server sends its prefetches elsewhere. On loopback the
 * call never leaves the container (ADR-0050). `PORT` is the port the server
 * listens on; `next start`, `next dev` and the image all read it.
 */
export const resolveSelfOrigin = (): string => `http://127.0.0.1:${process.env.PORT ?? "3000"}`;

/**
 * Error-monitoring configuration. Server-only, and `null` when unset.
 *
 * `SENTRY_DSN` and `APP_RELEASE` are the names `lakira-backend` uses. Neither is
 * `NEXT_PUBLIC_`: Sentry runs only on the server here (ADR-0024), so the browser
 * never needs the DSN. `null` means reporting is off, which is the default and
 * what a fork without an account gets.
 */
export const getMonitoringConfig = (): { dsn: string; release?: string } | null => {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) return null;

  const release = process.env.APP_RELEASE?.trim();
  return release ? { dsn, release } : { dsn };
};

/** The shortest `LOG_ACTOR_KEY` accepted; a shorter one is treated as unset. */
export const LOG_ACTOR_KEY_MIN_LENGTH = 32;

/**
 * The key the log actor is computed under (ADR-0063; kit `security-logging`,
 * D-03). Server-only, and `undefined` when unset or shorter
 * than {@link LOG_ACTOR_KEY_MIN_LENGTH}: log lines then carry no actor, and no
 * request fails. Whoever holds it and the user ids can link a line to its user,
 * so it is a secret like any other.
 */
export const getLogActorKey = (): string | undefined => {
  const key = process.env.LOG_ACTOR_KEY?.trim();
  return key && key.length >= LOG_ACTOR_KEY_MIN_LENGTH ? key : undefined;
};
