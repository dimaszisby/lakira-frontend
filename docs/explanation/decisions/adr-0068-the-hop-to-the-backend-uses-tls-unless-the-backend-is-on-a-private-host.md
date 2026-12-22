# ADR-0068 - The hop to the backend uses TLS unless the backend is on a private host

- **Status:** Accepted
- **Date:** 2026-12-22
- **Related:** ADR-0047 (the frontend runs on the backend's VPS), ADR-0050 (server-side calls reach
  the proxy on loopback), ADR-0059 (the proxy writes its own forwarded and caching headers)
- **Origin:** issue #268; security audit 2026-11-28, finding S-22

---

## Context

Every request the proxy forwards carries the caller's access token as a bearer header, and the
refresh, logout and organization-switch calls carry the refresh token too. The proxy reaches the
backend at `getApiBaseUrl()` (`src/lib/env.ts`): `API_URL`, falling back to
`NEXT_PUBLIC_API_BASE_URL`. Nothing checked its scheme, so a production deployment configured with
`http://` to a public address would send every session over the internet in clear text. The
2026-11-28 audit graded ASVS 12.3.1 and 12.3.3 Partial for it (S-22).

Plain HTTP is not always wrong here. On the VPS the frontend and the backend run in one stack on a
private Docker network, and the proxy reaches the backend by its Compose service name (ADR-0047);
TLS inside that network would add certificates to manage and protect nothing the network does not
already. CI's production builds reach a backend on `http://localhost:8001`, and the image smoke test
on `127.0.0.1`.

## Decision

In production, `getApiBaseUrl()` throws when the backend URL uses plain `http` to a host that is
not private (`isPrivateHttpHost`). A host is private when it is:

- loopback: `localhost`, a name under `.localhost`, `127.0.0.0/8` or `::1`;
- a private IP literal: `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, or `fc00::/7` for IPv6;
- `host.docker.internal`, Docker's name for the machine a container runs on;
- a single-label name, with no dot, such as the backend's Compose service on the stack's network.

`https` is accepted to any host. Outside production nothing changes, so a developer can point at
any backend.

The throw happens where the URL is used, as the existing one for an unset URL does: the proxy
answers 500 and logs `proxy.api_base_url_missing` at error, so the misconfiguration reaches the
error monitoring on the first proxied request, and nothing goes out over the network.

## Options considered

- **An allowlist variable, `API_HTTP_HOSTS`, naming the hosts plain HTTP may reach.** The most
  explicit, but one more variable for every deployment to set, and the hosts it would name are the
  ones the rule above already recognises.
- **`https` always, except loopback.** Rejected: it would require TLS between two containers on a
  private network the stack owns, for no protection the network does not give.

## Consequences

- A production deployment with `http://` to a public host fails closed: every proxied call answers
  500 until the URL is fixed, rather than sending sessions in clear text.
- The check runs on each call, not at startup. A misconfigured deployment starts and passes a health
  check that does not reach the backend; the first proxied request reports it.
- A name may carry the trailing dot of its fully qualified form (`backend.`), and is judged
  without it.
- Token refresh and logout call `getApiBaseUrl()` too. On a refused URL they fail soft, as on an
  unset one: a refresh is unavailable and logs `auth.refresh.unreachable` at `warn`, and logout still
  clears the cookies. The proxy's `proxy.api_base_url_missing` at `error` is the signal to watch.
- A single-label name is trusted to be on the private network. A resolver with a DNS search domain
  could resolve one to a public address; on the VPS the name is the Compose service, which Docker's
  own resolver answers first.
- A URL that `new URL()` cannot parse is not judged here; it fails where it is used, as before.
- Finding S-22 stays Open in the audit's findings log until the next dated audit confirms it.

## References

- `src/lib/env.ts`, `isPrivateHttpHost` and `getApiBaseUrl`
- `docs/reference/configuration.md`, `API_URL`
- `docs/internal/audits/security/audit-2026-11-28/findings-log.md`, S-22
