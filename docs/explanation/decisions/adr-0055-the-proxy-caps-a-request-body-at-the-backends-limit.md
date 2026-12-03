# ADR-0055 — The proxy caps a request body at the backend's limit

- **Status:** Accepted
- **Date:** 2026-12-04
- **Related:** none superseded. It reuses the byte cap of ADR-0034 (`src/lib/read-capped.ts`) for
  the request side
- **Origin:** issue #250, under two days and so without a kit; security audit 2026-11-28, S-01

---

## Context

The API proxy (`src/app/api/proxy/[...path]/route.ts`) holds a request body in memory before it
forwards it, so that the retry after a refresh can send it again. The backend has its own limit,
`REQUEST_BODY_LIMIT`, `"1mb"` by default, and its contract declares the 413 it answers past it
(`PayloadTooLargeError`). This record bounds what the proxy holds to the same limit.

Every operation with a request body takes `application/json`, and none uploads a file.

## Decision

The proxy reads a request body through `readCappedBytes` (`src/lib/read-capped.ts`), capped at
**1 MiB** (`MAX_REQUEST_BODY_BYTES`), the backend's default limit.

- A declared `Content-Length` over the cap is refused before any of the body is read. A body that
  declares no length, or declares less than it sends, is counted as it streams, and the read stops
  at the chunk that passes the cap.
- Past the cap, nothing is forwarded. The proxy answers 413 with the backend's own envelope,
  `{ status: "fail", message: "request entity too large" }`, and logs `proxy.request_too_large` at
  `warn`, with the path, the method and the cap, never the body.
- The cap applies after the path check and the deny-by-default session check, neither of which
  reads the body.
- The bytes are forwarded as they arrived, never decoded, and the same bytes go on the retry.

## Options considered

- **Cap the body in the proxy, at the backend's limit.** Chosen. It bounds what the app itself
  holds, whatever stands in front of it, and it never refuses a body the backend would accept.
- **Leave it to the reverse proxy's limit, such as nginx's `client_max_body_size`.** Rejected as
  the only control. The VPS is not deployed yet (#194), and a fork may run behind a proxy with no
  such limit, or none at all. It remains worth setting there too.
- **Stream the body to the backend instead of holding it.** Rejected. A streamed body can be sent
  once, so the retry after a refresh would have nothing to send, and a 15-minute access token makes
  that retry routine (ADR-0054).
- **Next's `proxyClientMaxBodySize`.** Rejected: it covers the edge gate (`src/proxy.ts`), and
  route handlers, the proxy included, are outside its matcher.
- **A smaller cap.** Not now. Every body the app sends is far under 1 MiB, but the contract states
  no smaller bound, and a cap below the backend's would refuse requests the backend accepts.

## Consequences

- A deployment that raises `REQUEST_BODY_LIMIT` on the backend must raise
  `MAX_REQUEST_BODY_BYTES` with it, or the proxy refuses what the backend would take. Nothing
  checks the two against each other.
- The cap is per request. Limits across requests belong to the reverse proxy in front of the app.
- `readCapped` is now a text decode over `readCappedBytes`, so the telemetry intakes and the
  error-body filter read through the same code as before.

## References

- Issue #250; `docs/internal/audits/security/audit-2026-11-28/remediation-tracker.md`, S-01
- `src/lib/read-capped.ts`, `readCappedBytes`
- `src/app/api/proxy/[...path]/route.ts`, `MAX_REQUEST_BODY_BYTES`
- lakira-backend, `REQUEST_BODY_LIMIT`; the contract's `PayloadTooLargeError`
- `.claude/rules/security.md`, `docs/reference/routes-and-proxy.md`
