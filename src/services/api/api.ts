// utils/api.ts

import type { AxiosError } from "axios";
import axios from "axios";
import axiosRetry, { isNetworkError } from "axios-retry";

import { resolveSelfOrigin } from "@/lib/env";

/**
 * Api Client using Axios
 */

const API_PROXY_PATH = "/api/proxy";

function resolveBaseUrl() {
  // In the browser a relative path is enough; the proxy is same-origin.
  if (typeof window !== "undefined") return API_PROXY_PATH;

  // On the server the request needs an absolute URL: this server on loopback,
  // so a server-side prefetch never leaves the container and the browser's
  // address it forwards arrives as sent (ADR-0050).
  return new URL(API_PROXY_PATH, resolveSelfOrigin()).toString();
}

const api = axios.create({
  baseURL: resolveBaseUrl(),
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
});

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

/**
 * A 4xx is an answer, and stays the same when the request is sent again. That includes a 429, whose
 * wait can be 15 minutes. Anything that saves is sent again only when the caller gave it an
 * idempotency key, since the first try may have worked.
 */
const isWorthAnotherTry = (error: AxiosError): boolean => {
  const { method = "", headers } = error.config ?? {};
  const isRepeatable =
    SAFE_METHODS.includes(method.toUpperCase()) || !!headers?.["Idempotency-Key"];
  const status = error.response?.status;
  return isRepeatable && (status === undefined ? isNetworkError(error) : status >= 500);
};

/**
 * The only place that sends a failed request again: TanStack Query's own retries are off in
 * `src/app/providers.tsx`, because two layers multiply each other's tries (ADR-0077).
 */
axiosRetry(api, {
  retries: 3,
  // Backoff with jitter, 1.4 to 1.7 seconds in all. Without the error, whose `Retry-After` it would
  // wait out while the page says "loading".
  retryDelay: (tries) => axiosRetry.exponentialDelay(tries),
  retryCondition: isWorthAnotherTry,
});

export default api;
