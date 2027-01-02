# Security audit 2027-01-02 — Findings log

- **Audited commit:** `f4553ee535071c57375c26d297de74d47dc3271a`. Every `file:line` is at that commit.
- **Sources:** the [threat model](threat-model.md), the [control matrix](control-matrix.md) and the
  [probe log](probe-log.md). Every row graded Partial or Not met names its finding.
- **Numbering** goes on from the [2026-11-28 log](../audit-2026-11-28/findings-log.md), which ended at S-36.
- **Categories:** the OWASP Top 10:2025, chosen by description.
- **Labels:** as [D-04](../decisions.md) sets. The four ordinary bugs, S-45 to S-48, are labelled as bugs.
- **Disclosure:** S-37 to S-44 are not fixed. They record class, severity, status and category only.

## The earlier findings

**All 31 findings that the last tracker marks Fixed are confirmed. None is reopened.** "Broken once" means that
the control was broken in a throwaway copy and its test failed ([probe log](probe-log.md#each-fix-broken-once)).

| Finding | Severity | Proof | Result |
| --- | --- | --- | --- |
| S-01 | High | P-13; broken once | Confirmed |
| S-02 | Medium | P-05; broken three ways | Confirmed |
| S-03 | Medium | P-04; broken once | Confirmed |
| S-04 | Medium | P-09; broken once | Confirmed |
| S-05 | Low | P-10, P-11; broken once | Confirmed |
| S-06 | Low | P-11; broken twice | Confirmed |
| S-07 | Low | `Dockerfile:8`; nothing enforces it | Confirmed |
| S-09 | Low | P-12; nothing enforces it | Confirmed |
| S-10 | Low | P-12; nothing enforces it | Confirmed |
| S-11 | Low | P-12 | Confirmed |
| S-12 | Low | P-12 | Confirmed |
| S-13 | Low | P-12 | Confirmed |
| S-14 | Low | P-15; both names broken | Confirmed; the refresh cookie can have only `__Secure-`, accepted in ADR-0062 (3.3.3) |
| S-15 | Low | broken once | Confirmed |
| S-16 | Low | broken once | Confirmed |
| S-17 | Low | lakira-backend ADR-0130, read and not waited for | Confirmed |
| S-18 | Low | P-15; broken once | Confirmed |
| S-19 | Low | broken once | Confirmed |
| S-20 | Low | P-01; broken once | Confirmed |
| S-21 | Low | broken once | Confirmed |
| S-22 | Low | broken once | Confirmed; plain `http` to a private host stays, accepted in ADR-0068 (12.3.1, 12.3.3) |
| S-23 | Low | both calls broken | Confirmed |
| S-24 | Low | broken once | Confirmed; shipping `info` and `warn` lines off the host waits on #194 (16.4.3) |
| S-25 | Low | `SECURITY.md:45-66` | Confirmed; what 15.1.1 still asks for is in S-52 |
| S-26 | Low | P-07; broken once | Confirmed |
| S-27 | Low | P-01, P-07; broken once | Confirmed |
| S-28 | Low | P-14; broken once | Confirmed |
| S-29 | Info | P-01; broken once | Confirmed |
| S-31 | Info | P-08; broken once | Confirmed |
| S-32 | Info | broken once | Confirmed |
| S-33 | Info | `docs/explanation/data-classification.md` | Confirmed; what it leaves out is in S-52 |

The five others:

| Finding | Status on 2026-11-28 | Now |
| --- | --- | --- |
| S-08 | Filed | The scan and the SBOM hold (P-10, and CI's `image` job). Provenance stays open, with #194 |
| S-30 | Accepted | Unchanged (P-08) |
| S-34 | Accepted | Unchanged (ADR-0030) |
| S-35 | Filed | Unchanged: TLS waits on #194 |
| S-36 | Accepted | Unchanged |

Of the 2026-11-14 run's findings, N17, N19 and N20 hold (P-02, P-03, P-13). N21 holds for revival and for
saves, and not for reads through the proxy: that part is S-45.

## New findings

| Severity | Open | Accepted | Total |
| --- | --- | --- | --- |
| High | 0 | 0 | 0 |
| Medium | 2 | 0 | 2 |
| Low | 8 | 1 | 9 |
| Info | 6 | 1 | 7 |
| **Total** | **16** | **2** | **18** |

| S | Severity | Category | Title | Status | Threat | Matrix rows | Probe | Issue |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S-37 | Medium | A01 | Separation of users' data on the server | Open | T-36 | 14.2.2 | withheld | to be filed |
| S-38 | Low | A06 | Resource use on the app server | Open | T-37 | 15.1.3, 15.2.2 | withheld | to be filed |
| S-39 | Low | A10 | Unusual requests at the API proxy | Open | T-38 | 2.4.1 | withheld | to be filed |
| S-40 | Low | A07 | The end of a session | Open | T-39 | 7.2.4, 7.4.1, 16.5.2 | withheld | to be filed |
| S-41 | Low | A07 | Data left in the browser | Open | T-40 | 14.2.4, 14.3.1 | withheld | to be filed |
| S-42 | Low | A07 | Links in emails | Open | T-41 | 14.2.1 | withheld | to be filed |
| S-43 | Info | A01 | Server-side requests | Open | T-42 | 15.3.2 | withheld | to be filed |
| S-44 | Low | A09 | Logging of authentication events | Open | T-43 | 16.3.1 | withheld | to be filed |
| S-45 | Medium | A10 | A read gets no answer while the backend cannot renew the session | Open | T-44 | 16.5.2 | P-16 | #467 |
| S-46 | Low | A06 | A page writes into an organization it does not show | Open | T-45 | — | P-17 | #468 |
| S-47 | Low | A07 | One wrong password counts twice | Open | — | — | stand-in backend | #469 |
| S-48 | Info | A05 | The log form has no upper limit | Open | — | 2.2.1 | — | #470 |
| S-49 | Info | A02 | `base-uri` is `'self'`, not `'none'` | Open | — | 3.4.3 | — | to be filed |
| S-50 | Info | A02 | Two of Next's own content types have no charset | Open | — | 4.1.1 | P-01 | to be filed |
| S-51 | Info | A07 | A password of 64 characters may be too long in bytes | Open | — | 6.2.9 | — | to be filed |
| S-52 | Info | A06 | Documents leave out what the standard asks for | Open | — | 11.1.1, 11.1.2, 13.3.1, 14.1.1, 14.1.2, 15.1.1, 16.1.1, GV.SC, PR.PS-02 | — | to be filed |
| S-53 | Low | A03 | An install script runs unless it is listed, and Alpine packages float | Accepted | — | GV.SC, SLSA Pins, Install scripts | — | none: ADR-0019, ADR-0071 |
| S-54 | Info | A01 | Revival changes state on a `GET` | Accepted | — | 3.5.3 | — | none: below |

Most of them were there on 2026-11-28 and that run missed them. A separate reader tried to prove S-37 to
S-43 and S-45 to S-47 wrong before they were recorded.

## Withheld findings

### S-37 — Separation of users' data on the server

- **Severity:** Medium. **Category:** A01:2025. **Status:** Open.
- **Withheld** (`SECURITY.md`).

### S-38 — Resource use on the app server

- **Severity:** Low. **Category:** A06:2025. **Status:** Open.
- **Withheld** (`SECURITY.md`).

### S-39 — Unusual requests at the API proxy

- **Severity:** Low. **Category:** A10:2025. **Status:** Open.
- **Withheld** (`SECURITY.md`).

### S-40 — The end of a session

- **Severity:** Low. **Category:** A07:2025. **Status:** Open.
- **Withheld** (`SECURITY.md`).

### S-41 — Data left in the browser

- **Severity:** Low. **Category:** A07:2025. **Status:** Open.
- **Withheld** (`SECURITY.md`).

### S-42 — Links in emails

- **Severity:** Low. **Category:** A07:2025. **Status:** Open.
- **Withheld** (`SECURITY.md`).

### S-43 — Server-side requests

- **Severity:** Info. **Category:** A01:2025. **Status:** Open.
- **Withheld** (`SECURITY.md`).

### S-44 — Logging of authentication events

- **Severity:** Low. **Category:** A09:2025. **Status:** Open.
- **Withheld** (`SECURITY.md`).

## Public findings

### S-45 — A read gets no answer while the backend cannot renew the session

- **Severity:** Medium. **Category:** A10:2025.
- **Evidence:** P-16. The proxy waits for the cancel of a body that Next has copied
  (`src/app/api/proxy/[...path]/route.ts:389`), which never ends for a `GET`. The unit tests replace `fetch`, so
  they cannot see it. Details and steps: #467.

### S-46 — A page writes into an organization it does not show

- **Severity:** Low: the user belongs to both organizations, and nobody else can cause it.
  **Category:** A06:2025.
- **Evidence:** P-17. It concerns a new category, and a new metric without one (#468).

### S-47 — One wrong password counts twice

- **Severity:** Low: it slows the user, not an attacker. **Category:** A07:2025.
- **Evidence:** with an old refresh cookie present, one refused sign-in reached the stand-in backend as
  sign-in, refresh and sign-in (#469).

### S-48 — The log form has no upper limit

- **Severity:** Info. **Category:** A05:2025.
- **Evidence:** `src/features/metric-logs/types.ts:14-16`; the contract stops at 1,000,000 (#470).

### S-49 — `base-uri` is `'self'`, not `'none'`

- **Severity:** Info: an injected `<base>` could name only this site. **Category:** A02:2025.
- **Evidence:** `src/lib/csp.ts:78`, `next.config.ts:37`. ASVS 3.4.3 names `'none'`. `src/lib/__tests__/csp.test.ts`
  asserts `'self'`, so the fix changes that test too.

### S-50 — Two of Next's own content types have no charset

- **Severity:** Info: `nosniff` is set. **Category:** A02:2025.
- **Evidence:** `application/xml` on the sitemap (P-01), and `text/x-component` on client-side navigation, read in
  Next's source.

### S-51 — A password of 64 characters may be too long in bytes

- **Severity:** Info. **Category:** A07:2025.
- **Evidence:** the limit is 72 bytes, so 64 accented letters are refused. The limit is lakira-backend's, and
  the contract states it.

### S-52 — Documents leave out what the standard asks for

- **Severity:** Info. **Category:** A06:2025.
- **Evidence:**
  - when `LOG_ACTOR_KEY` is rotated, who may hold it, how an old one is destroyed, and one inventory of keys
    and algorithms (11.1.1, 11.1.2); where secrets are kept waits on #194 (13.3.1)
  - the data classification leaves out the tokens in emailed links, other members' names and addresses, waiting
    invites and the server's secrets, and sets out no retention or logging per level (14.1.1, 14.1.2)
  - how often routine npm updates are made (15.1.1, GV.SC, PR.PS-02)
  - who may read the logs, and for how long they are kept (16.1.1)

### S-53 — An install script runs unless it is listed, and Alpine packages float (Accepted)

- **Severity:** Low. **Category:** A03:2025.
- **Status:** Accepted by ADR-0019 and ADR-0071. The last run graded the install-script row Met; ADR-0019 itself says
  that a package not on the list still runs its script.

### S-54 — Revival changes state on a `GET` (Accepted)

- **Severity:** Info. **Category:** A01:2025.
- **Status:** Accepted: a redirected navigation is a `GET`. The refresh cookie is `SameSite=Strict`, so a
  request from another site carries nothing to redeem (`src/app/api/auth/revive/route.ts:115-167`).

## Gates

Run on a copy of the audited commit, with Node v26.5.0. `dev` was at the same commit.

| Gate | Command | Exit | Result |
| --- | --- | --- | --- |
| format | `npm run format` | 0 | Every file formatted |
| lint | `npm run lint` | 0 | No warning or error |
| css lint | `npm run lint:css` | 0 | Clean |
| typecheck | `npm run typecheck` | 0 | Clean |
| unit tests | `npx jest --coverage --config jest.unit.config.ts` | 0 | 174 suites, 2,106 tests |
| coverage | `npm run coverage:check` | 0 | Every folder goal met |
| integration | `npx jest --config jest.integration.config.ts` | 0 | 50 suites, 647 tests |
| build | `npm run build` | 0 | Compiled |
| `api:spec:check` | `npm run api:spec:check` | 0 | Same as lakira-backend's `dev` |
| `api:types:check` | `npm run api:types:check` | 0 | Types match the snapshot |
| `security:audit` | `npm run security:audit` | 0 | No high or critical advisory in production dependencies |
| `security:audit:full` | `npm run security:audit:full` | 0 | None high or critical; the two `glob` advisories wait upstream (#458) |
| e2e | `npm run test:e2e` | 0 | 35 tests |
| e2e (csp) | `npm run test:e2e:csp` | 0 | 7 tests |
| e2e (stack), e2e (csp, stack) | `frontend-stack-e2e` on GitHub | — | Passed in run 53180949624, on commit `99a198e`, whose files are identical to the audited commit's |

CI ran its own gates on the audited commit with the Node that `.nvmrc` pins, and passed (`frontend-ci` run 53187467538).
