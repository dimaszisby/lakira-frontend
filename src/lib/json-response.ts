import { NextResponse } from "next/server";

/**
 * The JSON this app writes itself names its charset, as the backend's does, so
 * nothing has to guess how to decode it (ADR-0059).
 */
export const JSON_CONTENT_TYPE = "application/json; charset=utf-8";

/**
 * Every response the API proxy and the auth routes return is about one user's
 * session or data, so no browser cache or intermediary may store it (ADR-0059).
 */
export const NO_STORE = "private, no-store";

/** A JSON answer written by a route handler: the body, its charset, and `no-store`. */
export const jsonResponse = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "content-type": JSON_CONTENT_TYPE, "cache-control": NO_STORE },
  });
