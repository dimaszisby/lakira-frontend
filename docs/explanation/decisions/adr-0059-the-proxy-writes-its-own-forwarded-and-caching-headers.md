# ADR-0059 — The proxy writes its own forwarded and caching headers

- **Status:** Accepted
- **Date:** 2026-12-08
- **Related:** none superseded. It extends
  [ADR-0049](./adr-0049-the-proxy-forwards-the-client-address-the-reverse-proxy-reported.md), which
  made `X-Forwarded-For` the proxy's own, to every `X-Forwarded-*` header; it uses
  `resolveAppOrigin()`, which
  [ADR-0050](./adr-0050-server-side-calls-carry-the-browsers-address-and-reach-the-proxy-on-loopback.md)
  left serving only `robots.ts` and `sitemap.ts`
- **Origin:** issue #255, under two days and so without a kit; security audit 2026-11-28, S-26,
  S-27 and S-28

---

## Context

The API proxy (`src/app/api/proxy/[...path]/route.ts`) copies the browser's request headers to the
backend, less a blocklist, and the backend's response headers to the browser, less the ones it
removes. Three findings of the 2026-11-28 audit concern what that left to others:

- **S-28.** `X-Forwarded-Host` and `X-Forwarded-Proto` reached the backend as the client sent
  them. The backend refuses plain HTTP in production with `req.secure`, which Express reads from
  `X-Forwarded-Proto` behind `TRUST_PROXY` (lakira-backend `src/shared/middleware/http-pipeline.ts`).
  It reads nothing from `X-Forwarded-Host`. Whether the hop from this server to the backend is
  itself HTTPS is not decided (#268), and the reverse proxy in front of the app is not deployed
  (#194).
- **S-26.** A relayed response carried whatever `Cache-Control` the backend sent, which for JSON is
  none.
- **S-27.** The JSON the proxy and `/api/auth/logout` wrote themselves was `application/json` with
  no charset; the backend's names `charset=utf-8`.

## Decision

**No client `X-Forwarded-*` header reaches the backend.** They are dropped by prefix, next to the
existing blocklist. The proxy writes the two the backend uses:

- `X-Forwarded-For`, from the address the reverse proxy reported, as ADR-0049 set out;
- `X-Forwarded-Proto`, from the protocol of `resolveAppOrigin()`, the app's configured public
  origin. It describes the browser's connection to the app, which the app's configuration states.
  The fallback when nothing is configured is `https` in production, and an origin that does not
  parse reads as `https` too (`protocolOf`, `src/lib/app-protocol.ts`), so a malformed value
  cannot fail every proxied request.

`X-Forwarded-Host` is not sent.

**Every response from the proxy and `/api/auth/logout` is `Cache-Control: private, no-store`.** A
relayed response has the backend's `Cache-Control` replaced, signed in or not. The JSON they write
themselves goes through `jsonResponse` (`src/lib/json-response.ts`), which sets `no-store` and
`application/json; charset=utf-8`; a filtered error body names the charset too.

## Options considered

- **`X-Forwarded-Proto` from the configured origin.** Chosen. The client no longer chooses it, and
  the backend's HTTPS check keeps working whether the backend hop is HTTP or HTTPS.
- **Send no `X-Forwarded-Proto` at all.** Rejected. Over a plain-HTTP backend hop, every request
  would read as insecure and the backend would refuse all of them in production. That hop is #268's
  to decide, and this change should not decide it by breaking one of the options.
- **Pass it through when the reverse proxy is known to overwrite it.** Rejected. Nothing in this
  repository can know that, and the reverse proxy is not deployed (#194).
- **Send `X-Forwarded-Host` from the configured origin too.** Rejected. The backend reads nothing
  from it, so it would be surface with no reader.
- **`no-store` only on a response to a request that carried a session.** Rejected. Every response
  the proxy relays is per-user API data or an answer about a session; a narrower rule is more to
  reason about for nothing gained.

## Consequences

- The backend's HTTPS check now trusts the app's configuration rather than the hop or the client.
  This is a deliberate coupling: the `NEXT_PUBLIC_APP_URL` build argument of the production image
  now decides what the backend is told. An image built with an `http://` URL while TLS ends at the
  reverse proxy sends `X-Forwarded-Proto: http`, and a backend that requires HTTPS refuses every
  call. The `Dockerfile` accepts either scheme today; a check for a non-local `http://` URL belongs
  with #268, once the hop is decided.
- Server-side prefetches, which reach the proxy on loopback (ADR-0050), now carry the same
  `X-Forwarded-Proto` as a browser's request.
- `/api/auth/logout` and `refreshAccessToken` call the backend directly and send no
  `X-Forwarded-Proto`. That, with the hop's own transport, belongs to #268.
- No browser or intermediary stores an API response, so a revalidation by `ETag` cannot happen
  either. TanStack Query's cache is the app's cache.

## References

- Issue #255; `docs/internal/audits/security/audit-2026-11-28/remediation-tracker.md`, S-26 to
  S-28
- `src/app/api/proxy/[...path]/route.ts`, `FORWARDED_PREFIX`; `src/lib/app-protocol.ts`;
  `src/lib/json-response.ts`;
  `src/app/api/auth/logout/route.ts`
- The proxy's suites "the caching and the content type a response declares" and "the forwarded
  headers a request carries to the backend"
- `.claude/rules/security.md`, `.claude/rules/data-access.md`, `.claude/rules/environment.md`,
  `docs/reference/routes-and-proxy.md`, `docs/reference/environments.md`
