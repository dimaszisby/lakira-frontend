/**
 * The protocol of the app's public origin, as the API proxy states it to the
 * backend in `X-Forwarded-Proto` (ADR-0059).
 *
 * An origin that does not parse, or names another scheme, reads as `https`, the
 * same fallback `resolveAppOrigin()` uses in production. A malformed
 * `NEXT_PUBLIC_APP_URL` must not make every proxied request throw.
 */
export const protocolOf = (origin: string): "http" | "https" => {
  try {
    return new URL(origin).protocol === "http:" ? "http" : "https";
  } catch {
    return "https";
  }
};
