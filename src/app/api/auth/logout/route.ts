import { cookies } from "next/headers";

import {
  BACKEND_REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from "@/constants/app";
import { clearSessionCookies } from "@/lib/auth-refresh";
import { clientAddress } from "@/lib/client-address";
import { getApiBaseUrl } from "@/lib/env";
import { jsonResponse } from "@/lib/json-response";
import { currentRequestId, REQUEST_ID_HEADER, withLogContext } from "@/lib/log-context";
import { logger } from "@/lib/logger";
import { CROSS_ORIGIN_BODY, isCrossOriginUnsafeRequest } from "@/lib/request-origin";

/**
 * End the session, on the backend and on this origin.
 *
 * ## Why the client calls here rather than the proxy
 *
 * It used to call `POST /api/proxy/auth/logout`, which revoked the refresh
 * family upstream and then changed nothing locally: the proxy strips the
 * backend's `Set-Cookie`, and this route — the only code that deletes
 * the session cookie — was never reached. The app reported "Logged out
 * successfully" and pushed to `/login`, which saw the surviving cookie and
 * redirected back to the dashboard. The session outlived every attempt to end
 * it.
 *
 * Being a route handler rather than a proxied call is also what lets the
 * backend hear about it at all. The refresh cookie is scoped to `/api`, so it
 * reaches this path, and it is the only credential the backend's `/auth/logout`
 * can use to find the token family to revoke.
 *
 * ## The upstream call cannot fail the logout
 *
 * A user who asks to be logged out is logged out, whatever the backend says. An
 * unreachable backend leaves a refresh token live until it expires, which is
 * worth a log line; refusing to clear the cookies would leave the session fully
 * usable, which is worse in every way.
 *
 * ## The browser's address
 *
 * Sent as `/api/proxy` sends it, so the backend counts the call against this
 * user's rate-limit budget rather than this server's (ADR-0050).
 *
 * ## Only from the app's own pages
 *
 * A request from a page on another origin is refused before anything else, and
 * the session is left as it was (ADR-0056).
 */
async function handleLogout(request: Request) {
  if (isCrossOriginUnsafeRequest(request.method, request.headers)) {
    logger.warn("auth.logout.cross_origin");
    return jsonResponse(CROSS_ORIGIN_BODY, 403);
  }

  const cookieStore = await cookies();
  const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;
  const accessToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  try {
    const headers = new Headers();
    if (refreshToken) headers.set("cookie", `${BACKEND_REFRESH_COOKIE_NAME}=${refreshToken}`);
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    const address = clientAddress(request.headers);
    if (address) headers.set("X-Forwarded-For", address);
    // The id on this request's log lines, for the backend's lines (D-04).
    const requestId = currentRequestId();
    if (requestId) headers.set(REQUEST_ID_HEADER, requestId);

    const upstream = await fetch(`${getApiBaseUrl()}/auth/logout`, {
      method: "POST",
      headers,
      cache: "no-store",
      // The request carries both tokens, so it goes to the backend and nowhere
      // else. A redirect is not followed; as any other non-2xx, it is logged as
      // rejected below and the cookies are still cleared (S-23, #269).
      redirect: "manual",
    });

    if (!upstream.ok) {
      logger.warn("auth.logout.upstream.rejected", { status: upstream.status });
    }
  } catch (error) {
    logger.warn("auth.logout.upstream.unreachable", { error });
  }

  const response = jsonResponse({ ok: true });
  clearSessionCookies(response.cookies);
  return response;
}

/** The session's actor and a minted request id on every line (kit `security-logging`). */
export const POST = withLogContext(handleLogout, { mintRequestId: true });
