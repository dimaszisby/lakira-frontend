# Security audit 2027-01-02 — Threat model

- **Audited commit:** `f4553ee535071c57375c26d297de74d47dc3271a`.
- **Method:** the [2026-11-28 threat model](../audit-2026-11-28/threat-model.md) was read again against today's
  code. Its assets, actors, data-flow diagram and seven trust boundaries still describe the system, so they are
  not repeated. This file records what changed, the status of each of its threats, and the new ones.

## What changed in the system

| Change | Boundary | Decision |
| --- | --- | --- |
| The cookies are `__Host-lakira_token` and `__Secure-lakira_refresh` | TB1, TB2, TB3 | ADR-0062 |
| A state-changing request must come from the app's own origin | TB2, TB3 | ADR-0056 |
| The proxy caps a request body, and relays no CORS policy | TB2 | ADR-0055, ADR-0057 |
| The proxy writes the forwarded headers itself, and marks every answer `no-store` | TB2, TB5 | ADR-0059 |
| The browser's `Cookie` header no longer reaches the backend; only an operation that takes the refresh token gets it | TB2 | ADR-0066 |
| The backend is reached over TLS unless it is on a private host | TB2, TB3 | ADR-0068 |
| Log lines carry a keyed actor and a request id, so the app now has a secret of its own | TB6 | ADR-0063 |
| Users change their password and email address, see their sessions and end them | TB2 | — |
| A page offers what the user's role allows, and notices that a membership ended | TB2 | ADR-0090, ADR-0091 |
| The image holds no package manager, and its user cannot rewrite its files | TB5, TB7 | ADR-0060 |
| The base image is pinned by digest; CI scans the image and keeps its SBOM | TB7 | ADR-0061, ADR-0071 |
| CodeQL, secret scanning, push protection and Dependabot are on | TB7 | ADR-0072 |

## The threats of 2026-11-28

| Threat | Was | Now | Evidence |
| --- | --- | --- | --- |
| T-01 | Partial | Accepted | ADR-0030; `src/lib/csp.ts:72` (S-34) |
| T-02 | Open | Mitigated | P-01 |
| T-03 | Mitigated | Mitigated | P-02; still held by Next alone |
| T-04, T-07 | Partial | Mitigated | P-05 |
| T-05 | Open | Mitigated | P-04 |
| T-06 | Open | Mitigated | P-13 |
| T-08 | Partial | Mitigated | `Dockerfile:8` |
| T-09 | Accepted | Accepted | S-36 |
| T-10, T-11 | Partial | Mitigated | P-12 |
| T-12, T-13 | Partial | Mitigated | P-12 |
| T-14 | Open | Mitigated | P-12 |
| T-15 | Open | Partial | P-10; provenance waits for the deploy pipeline (S-08, #194) |
| T-16 | Partial | Mitigated | `eslint.config.mjs:309-312` |
| T-17 | Partial | Accepted | The refresh cookie can have only `__Secure-` (ADR-0062) |
| T-18, T-28 | Partial | Mitigated | P-07; two of Next's own types have no charset (S-50) |
| T-19 | Partial | Mitigated | P-14 |
| T-20 | Open | Mitigated | `src/constants/zod-rules.ts:67` |
| T-21 | Open | Mitigated | `src/app/(app)/account/page.tsx:122` |
| T-22 | Partial | Mitigated | `src/constants/zod-rules.ts:49-53` |
| T-23 | Open | Mitigated | lakira-backend ADR-0130 |
| T-24 | Open | Mitigated | P-15 |
| T-25 | Partial | Mitigated | `src/app/(app)/_components/useSignOut.ts` |
| T-26 | Partial | Accepted | Plain `http` only to a private host (ADR-0068) |
| T-27 | Partial | Partial | A classification exists; it is not complete (S-52) |
| T-29 | Partial | Mitigated | `SECURITY.md:45-66` (ADR-0067) |
| T-30 | Partial | Mitigated | `src/lib/auth-refresh.ts:152`, `src/app/api/auth/logout/route.ts:78` |
| T-31 | Partial | Partial | The inventory, the actor and failed sign-ins are in place; shipping waits on #194 (S-24) |
| T-32 | Open | Mitigated | P-01 |
| T-33 | Open | Mitigated | P-09 |
| T-34, T-35 | Open | Mitigated | P-10, P-11 |

## New threats

| Threat | Boundary | Class | Status | Finding |
| --- | --- | --- | --- | --- |
| T-36 | TB4 | Separation of users' data on the server | Partial, details withheld | S-37 |
| T-37 | TB2, TB3 | Resource use on the app server | Partial, details withheld | S-38 |
| T-38 | TB2 | Unusual requests at the API proxy | Partial, details withheld | S-39 |
| T-39 | TB3 | The end of a session | Partial, details withheld | S-40 |
| T-40 | TB1 | Data left in the browser | Partial, details withheld | S-41 |
| T-41 | TB1 | Links in emails | Partial, details withheld | S-42 |
| T-42 | TB4 | Server-side requests | Partial, details withheld | S-43 |
| T-43 | TB2 | Logging of authentication events | Partial, details withheld | S-44 |
| T-44 | TB2 | A read gets no answer while the backend cannot renew the session | Open | S-45 |
| T-45 | TB2 | A page writes into an organization it does not show | Open | S-46 |
