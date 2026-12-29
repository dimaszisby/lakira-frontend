import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import {
  BACKEND_REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_PATH,
  REFRESH_MAX_AGE_SECONDS,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
  SESSION_MAX_AGE_SECONDS,
} from "@/constants/app";
import { protocolOf } from "@/lib/app-protocol";
import {
  buildUpstreamUrl,
  isPublicApiPath,
  isSignInApiPath,
  isTokenIssuingApiPath,
  takesRefreshCookie,
} from "@/lib/auth-paths";
import type { RefreshResult } from "@/lib/auth-refresh";
import {
  applyRefreshedSession,
  captureRefreshCookie,
  clearSessionCookies,
  refreshAccessToken,
  takeIssuedToken,
} from "@/lib/auth-refresh";
import { clientAddress } from "@/lib/client-address";
import { getApiBaseUrl, resolveAppOrigin } from "@/lib/env";
import { JSON_CONTENT_TYPE, jsonResponse, NO_STORE } from "@/lib/json-response";
import {
  clearActor,
  currentRequestId,
  REQUEST_ID_HEADER,
  setActor,
  withLogContext,
} from "@/lib/log-context";
import { logger } from "@/lib/logger";
import { filterErrorBody, MAX_ERROR_BODY_BYTES } from "@/lib/proxy-error-body";
import { readCapped, readCappedBytes } from "@/lib/read-capped";
import {
  CROSS_ORIGIN_BODY,
  isCrossOriginUnsafeRequest,
  isFromAnotherSite,
} from "@/lib/request-origin";

/**
 * Request headers that are not passed on. The request id is one of them: the
 * backend takes an incoming id as the request's own, so a forwarded one would
 * let a browser choose what is written on the backend's log lines. The proxy
 * sends its own instead, the one on its own lines (kit `security-logging`, D-04).
 *
 * So are the three that name the client. The backend rate-limits by client
 * address, and a browser could otherwise send whichever one it liked. The proxy
 * writes `X-Forwarded-For` itself, from what the reverse proxy reported (ADR-0049).
 *
 * Every other `X-Forwarded-*` header is dropped by prefix too (`FORWARDED_PREFIX`):
 * the proxy states the protocol itself, from the app's configured origin, and
 * sends no host, since the backend reads none (ADR-0059).
 *
 * So is the browser's `Cookie` header. Its cookies are this server's to read:
 * the access token goes as the bearer header, and the refresh token only to an
 * operation that takes it, under the backend's name (ADR-0066).
 */
const FORWARDED_HEADER_BLOCKLIST = new Set([
  "connection",
  "cookie",
  "content-length",
  "host",
  REQUEST_ID_HEADER,
  "x-forwarded-for",
  "x-real-ip",
  "forwarded",
]);

/** Every header with this prefix is the proxy's to write, never the client's. */
const FORWARDED_PREFIX = "x-forwarded-";

/**
 * The body this proxy returns for the two 401s it issues on its own behalf:
 * no session cookie at all, and a cookie whose refresh could not rescue it.
 *
 * The `code` is what lets the UI tell those apart from an endpoint's own 401 —
 * a wrong password is also a 401, and `handleApiError` used to render both as
 * "Your session expired", telling users to log in on the login page. Status
 * alone cannot carry the difference; only this proxy knows it.
 */
const SESSION_EXPIRED_BODY = { error: "Session expired", code: "SESSION_EXPIRED" } as const;

/** The same, when the session ended because the user is no longer in its organization (ADR-0091). */
const MEMBERSHIP_ENDED_BODY = { error: "Membership ended", code: "MEMBERSHIP_ENDED" } as const;

/** Returned when the request to the backend fails outright, before any response. */
const UPSTREAM_UNREACHABLE_BODY = { error: "The server could not be reached." } as const;

/**
 * Returned when the backend reports a successful sign-in, registration, switch
 * or refresh but the response holds no token this app can store.
 */
const UNUSABLE_SESSION_BODY = { error: "The session could not be started." } as const;

/** Returned for a path that could reach outside the API base. Nothing is forwarded. */
const INVALID_PATH_BODY = { error: "Invalid path" } as const;

/**
 * The largest request body forwarded: the backend's own limit, `REQUEST_BODY_LIMIT`,
 * "1mb" by default, which body-parser reads as 1 MiB. Past it the body is not read
 * any further and nothing is forwarded (ADR-0055).
 */
const MAX_REQUEST_BODY_BYTES = 1024 * 1024;

/** The backend's own answer to a body past its limit, as its contract declares it. */
const REQUEST_TOO_LARGE_BODY = { status: "fail", message: "request entity too large" } as const;

/** Long enough to recognise a probe in the log, short enough not to be a payload. */
const MAX_LOGGED_PATH_LENGTH = 200;

type RouteContext = {
  params: Promise<{ path?: string[] }>;
};

async function proxyHandler(request: NextRequest, context: RouteContext) {
  // Resolved per request, not at module load: `next build` evaluates route
  // modules with no environment, and getApiBaseUrl() throws in production when
  // nothing is configured.
  let apiBaseUrl: string;
  try {
    apiBaseUrl = getApiBaseUrl();
  } catch (error) {
    // Through the logger, so it is a listed event, scrubbed, and forwarded.
    logger.error("proxy.api_base_url_missing", { error });
    return jsonResponse({ error: "API base URL is not configured" }, 500);
  }

  const params = await context.params;
  const rawSegments = params.path ?? [];
  // A public path's backend operation does not check the token, so nothing
  // would disprove an actor read from it: none, until a session is issued (D-05).
  if (isPublicApiPath(rawSegments)) clearActor();
  const targetPath = rawSegments.join("/");
  // The caller chooses the path, and every logged string is scrubbed by pattern.
  const loggedPath = targetPath.slice(0, MAX_LOGGED_PATH_LENGTH);

  // Before the session check on purpose: a path that leaves the API base is
  // refused whoever asks, and a 401 here would say only "log in and try again".
  const targetUrl = buildUpstreamUrl(apiBaseUrl, rawSegments);
  if (!targetUrl) {
    logger.warn("proxy.invalid_path", {
      path: loggedPath,
      method: request.method,
    });
    return jsonResponse(INVALID_PATH_BODY, 400);
  }

  // Before the session check, so a sign-in is judged too, and before the body
  // is read (ADR-0056).
  if (isCrossOriginUnsafeRequest(request.method, request.headers)) {
    logger.warn("proxy.cross_origin", { path: loggedPath, method: request.method });
    return jsonResponse(CROSS_ORIGIN_BODY, 403);
  }

  request.nextUrl.searchParams.forEach((value, key) => {
    targetUrl.searchParams.append(key, value);
  });

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value ?? null;

  // Deny by default. This was previously an allowlist of protected first
  // segments, which is a denylist by omission: any backend resource added
  // upstream proxied unauthenticated until someone remembered to list it.
  // `analytics/*` and `admin/_ping` were both exposed that way, and the
  // OpenAPI contract marks both as secured.
  if (!isPublicApiPath(rawSegments) && !token) {
    logger.warn("proxy.unauthenticated", { path: loggedPath, method: request.method });
    return jsonResponse(SESSION_EXPIRED_BODY, 401);
  }

  const upstreamHeaders = new Headers();
  request.headers.forEach((value, key) => {
    const name = key.toLowerCase();
    if (FORWARDED_HEADER_BLOCKLIST.has(name) || name.startsWith(FORWARDED_PREFIX)) return;
    upstreamHeaders.set(key, value);
  });

  // Without it the backend sees this server for every user, and they share one
  // rate-limit budget. Omitted when there is no usable address, which is that
  // shared budget again rather than a value someone chose.
  const address = clientAddress(request.headers);
  if (address) upstreamHeaders.set("X-Forwarded-For", address);

  // The id on this request's own log lines, so the backend's lines for it carry
  // the same one (D-04). Minted by `withLogContext`, never taken from the client.
  const requestId = currentRequestId();
  if (requestId) upstreamHeaders.set(REQUEST_ID_HEADER, requestId);

  // The backend's HTTPS check reads this. It describes the browser's connection
  // to the app, so it comes from the app's configured origin, never the client:
  // `resolveAppOrigin()` falls back to https in production (ADR-0059).
  upstreamHeaders.set("X-Forwarded-Proto", protocolOf(resolveAppOrigin()));

  if (token) {
    upstreamHeaders.set("Authorization", `Bearer ${token}`);
  } else {
    upstreamHeaders.delete("Authorization");
  }

  const hasBody = request.body !== null && !["GET", "HEAD"].includes(request.method);

  // A streamed body can only be consumed once, so buffer it when a retry is
  // possible. GET and HEAD have no body and stay streamed. Read through the cap,
  // never whole (ADR-0055).
  const bufferedBody = hasBody ? await readCappedBytes(request, MAX_REQUEST_BODY_BYTES) : null;
  if (hasBody && bufferedBody === null) {
    logger.warn("proxy.request_too_large", {
      path: loggedPath,
      method: request.method,
      maxBytes: MAX_REQUEST_BODY_BYTES,
    });
    return jsonResponse(REQUEST_TOO_LARGE_BODY, 413);
  }

  // Only an operation that takes the refresh cookie gets it (ADR-0066).
  const sendsRefreshCookie = takesRefreshCookie(rawSegments);
  const refreshCookie = request.cookies.get(REFRESH_COOKIE_NAME)?.value;

  const send = (bearer: string | null, refreshToken: string | undefined) => {
    const headers = new Headers(upstreamHeaders);
    if (bearer) headers.set("Authorization", `Bearer ${bearer}`);
    else headers.delete("Authorization");
    if (sendsRefreshCookie && refreshToken) {
      headers.set("cookie", `${BACKEND_REFRESH_COOKIE_NAME}=${refreshToken}`);
    }

    const init: RequestInit & { duplex?: "half" } = {
      method: request.method,
      headers,
      redirect: "manual",
    };
    if (bufferedBody !== null) {
      init.body = bufferedBody;
      init.duplex = "half";
    }
    return fetch(targetUrl, init);
  };

  let response: Response;
  let refreshed: RefreshResult | null = null;
  // The refresh could not reach the backend, or it answered 5xx or 429: nothing
  // says the session is over, so a 401 it could not rescue must not end it (#220).
  let isRefreshUnavailable = false;
  let sessionEndedBody: typeof SESSION_EXPIRED_BODY | typeof MEMBERSHIP_ENDED_BODY =
    SESSION_EXPIRED_BODY;

  try {
    response = await send(token, refreshCookie);

    // Retry once on 401. The backend issues 15-minute access tokens, so an
    // otherwise-valid session hits this constantly; without the retry the app
    // stops working a quarter of an hour after login.
    if (response.status === 401) {
      const outcome = await refreshAccessToken(refreshCookie, {
        address,
        userAgent: request.headers.get("user-agent"),
      });
      if (outcome.status === "unavailable") isRefreshUnavailable = true;
      if (outcome.status === "rejected" && outcome.reason === "membership_ended") {
        sessionEndedBody = MEMBERSHIP_ENDED_BODY;
      }
      if (outcome.status === "refreshed") {
        refreshed = outcome;
        logger.info("proxy.refreshed", { path: loggedPath });
        // The refresh redeemed `refreshCookie`. Presented again, the backend
        // reads it as reuse and revokes the whole session family, so the retry
        // carries the token the refresh rotated to, or none at all.
        response = await send(refreshed.token, refreshed.refreshToken ?? undefined);
      }
    }
  } catch (error) {
    // Refused, timed out, unresolvable: the one fault the backend cannot report
    // itself, so it is logged at `error` here. This used to escape as an
    // unhandled rejection and a bare 500.
    logger.error("proxy.upstream_unreachable", {
      path: loggedPath,
      method: request.method,
      error,
    });
    const unreachable = jsonResponse(UPSTREAM_UNREACHABLE_BODY, 502);

    // The refresh may have succeeded before the retry failed. The backend has
    // then already rotated the token, and dropping the new pair here would leave
    // the browser holding a redeemed one: its next refresh reads as replay and
    // the whole session family is revoked.
    if (refreshed) applyRefreshedSession(unreachable.cookies, refreshed);
    return unreachable;
  }

  // A backend 5xx is the backend's to report, and it does, tagged with the
  // request id this line carries too. `warn` keeps the line on stdout without a
  // second event.
  if (response.status >= 500) {
    logger.warn("proxy.upstream_error", {
      path: loggedPath,
      method: request.method,
      status: response.status,
    });
  }

  // A refused sign-in (ASVS 16.3.1): wrong credentials, or the rate limiter.
  // Only the status: the body holds the email and the password.
  if (
    request.method === "POST" &&
    isSignInApiPath(rawSegments) &&
    (response.status === 401 || response.status === 429)
  ) {
    logger.warn("proxy.sign_in.failed", { status: response.status });
  }

  // Read before the header is stripped. `/auth/login` issues the refresh cookie
  // here, and this is the only point it passes through: login runs
  // `POST /api/proxy/auth/login` from the browser, so a cookie dropped here is
  // gone. That is what it used to be — the header was deleted wholesale, the
  // refresh cookie never existed on this origin, and every session ended when
  // its 15-minute access token did.
  const issuedRefreshToken = captureRefreshCookie(response.headers);

  const responseHeaders = new Headers(response.headers);
  ["content-encoding", "transfer-encoding", "content-length"].forEach((header) =>
    responseHeaders.delete(header),
  );

  // The backend's own Set-Cookie still never goes through verbatim: it is
  // scoped to `Path=/api/v1/auth/refresh`, a path this origin does not serve,
  // so the browser would store a cookie it never sends back. The value is
  // re-issued below against this origin instead.
  responseHeaders.delete("set-cookie");

  // The backend's CORS policy is written for the backend's origin. The browser
  // reaches the proxy same-origin and needs no policy, so this origin sets
  // none. Removed by prefix, so a header the backend adds later is covered
  // too (ADR-0057).
  [...responseHeaders.keys()]
    .filter((name) => name.startsWith("access-control-"))
    .forEach((name) => responseHeaders.delete(name));

  // One user's data, or an answer about their session: nothing may store it,
  // whatever the backend said (ADR-0059).
  responseHeaders.set("cache-control", NO_STORE);

  // Five operations answer with the access token in the body. It is stored
  // here, in the same response that carries the refresh cookie, and removed
  // from what the browser receives: no client code ever holds it (ADR-0025).
  // The browser used to read it and post it back to be stored.
  let body: BodyInit | null = response.body;
  let issuedToken: string | null = null;

  const isSuccess = response.status >= 200 && response.status < 300;
  if (request.method === "POST" && isSuccess && isTokenIssuingApiPath(rawSegments)) {
    const issued = takeIssuedToken(await response.text());

    if (!issued) {
      // The backend broke its contract. Forwarding the response would report a
      // sign-in with no session behind it; for a switch it would leave the old
      // access token beside a refresh cookie for the new organization. Signed
      // out is the one state that is certainly consistent.
      logger.error("proxy.session.unusable_token", { path: loggedPath, status: response.status });
      const unusable = jsonResponse(UNUSABLE_SESSION_BODY, 502);
      clearSessionCookies(unusable.cookies);
      return unusable;
    }

    body = issued.body;
    issuedToken = issued.token;
    // From here on the request's lines name the session it issued, not the
    // cookie it arrived with: a sign-in is the new user's (D-03).
    setActor(issued.token);
    logger.info("proxy.session.issued", { path: loggedPath });
  }

  // A 401 that refresh could not rescue means the session is finished, and is
  // answered below in the proxy's own words. Decided here so its body is not read.
  const isUnrescued =
    response.status === 401 && !refreshed && token !== null && !isPublicApiPath(rawSegments);

  // Answered as a backend that cannot be reached, which is what it is, and with
  // both cookies kept: the next request can refresh once the backend is back.
  if (isUnrescued && isRefreshUnavailable) {
    logger.warn("proxy.refresh_unavailable", { path: loggedPath, method: request.method });
    await response.body?.cancel().catch(() => undefined);
    return jsonResponse(UPSTREAM_UNREACHABLE_BODY, 502);
  }

  const isSessionEnded = isUnrescued;

  // An error body reaches the browser only as the keys the frontend reads, so a
  // field the backend adds, or a `stack` it fails to gate, stops here (ADR-0034).
  if (response.status >= 400 && !isSessionEnded) {
    let raw: string | null;
    try {
      raw = await readCapped(response, MAX_ERROR_BODY_BYTES);
    } catch {
      // The backend went away mid-body; there is nothing whole to filter.
      raw = null;
    }
    const filtered = raw ? filterErrorBody(raw) : null;

    if (filtered) {
      body = filtered;
      responseHeaders.set("content-type", JSON_CONTENT_TYPE);
    } else {
      body = null;
      responseHeaders.delete("content-type");
      // An empty body is ordinary. Anything else dropped is worth a line: it is
      // what the user's message fell back from. The body itself is never logged.
      if (raw !== "") {
        logger.info("proxy.error_body_dropped", {
          path: loggedPath,
          status: response.status,
          reason: raw === null ? "too_large" : "not_json",
        });
      }
    }
  }

  const proxied = new NextResponse(body, {
    status: response.status,
    headers: responseHeaders,
  });

  // Rotation means the refresh token changes on every use. Persisting the new
  // pair is what keeps the next refresh working.
  if (refreshed) applyRefreshedSession(proxied.cookies, refreshed);

  // Last writer wins, and an upstream-issued cookie is newer than a rotation
  // performed before the request was sent.
  if (issuedRefreshToken) {
    proxied.cookies.set(REFRESH_COOKIE_NAME, issuedRefreshToken, {
      httpOnly: true,
      sameSite: "strict",
      secure: true,
      path: REFRESH_COOKIE_PATH,
      maxAge: REFRESH_MAX_AGE_SECONDS,
    });
  }

  // Last of all: a token the backend has just issued is newer than one a
  // refresh obtained on the way to asking for it.
  if (issuedToken) {
    proxied.cookies.set(SESSION_COOKIE_NAME, issuedToken, {
      ...SESSION_COOKIE_OPTIONS,
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
  }

  // A 401 that refresh could not rescue means the session is finished. Leaving
  // the cookies in place is what trapped users: the token was dead, every call
  // 401'd, and `/login` bounced back to the dashboard because a cookie existed.
  // Clearing here means the next navigation reaches the login form.
  if (isSessionEnded) {
    // A request from another site never carries the refresh cookie, so its
    // failed refresh tested nothing: the same 401, with both cookies kept
    // (ADR-0056). The app's own next request can still refresh.
    if (isFromAnotherSite(request.headers)) {
      logger.info("proxy.session.kept", { path: loggedPath });
      return jsonResponse(sessionEndedBody, 401);
    }

    logger.info("proxy.session.cleared", { path: loggedPath });

    // Replace the upstream body, not just the cookies. Having just ended the
    // session, the proxy knows more about this 401 than the backend does, and
    // the backend's own wording — "Unauthorized: Invalid token" — is not a
    // sentence to put in front of a user. The `code` is what keeps the UI from
    // rendering this the same way it renders a wrong password.
    const expired = jsonResponse(sessionEndedBody, 401);
    clearSessionCookies(expired.cookies);
    return expired;
  }

  return proxied;
}

/** Every method runs in one log context: the session's actor and a minted request id. */
const handler = withLogContext(proxyHandler, { mintRequestId: true });

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
