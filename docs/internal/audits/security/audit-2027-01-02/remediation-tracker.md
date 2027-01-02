# Security audit 2027-01-02 — Remediation tracker

- **Findings:** the [findings log](findings-log.md) describes each `S-NN`; this file tracks who fixes it
  and where.
- **Ranking:** the issue's labels rank it ([D-04](../decisions.md)); this file does not.
- **Disclosure:** S-37 to S-44 get a public placeholder issue and a private advisory each, once the owner
  agrees. Nothing here describes them beyond their class.
- **The earlier findings** keep their rows in the [2026-11-28 tracker](../audit-2026-11-28/remediation-tracker.md),
  which also records the expiry of `security.txt`. This run confirmed every one marked Fixed there.

## Statuses

| Status | Means |
| --- | --- |
| Draft | The issue or advisory is drafted and not filed |
| Filed | The issue is open; no fix has merged |
| Fixed | The fix has merged. The next dated run confirms it |
| Accepted | Recorded with its reason; no fix is planned |

## Tracker

| S | Severity | Title | Owner | Status | Issue | Advisory |
| --- | --- | --- | --- | --- | --- | --- |
| S-37 | Medium | Separation of users' data on the server | frontend | Draft | to be filed | private draft |
| S-38 | Low | Resource use on the app server | frontend | Draft | to be filed | private draft |
| S-39 | Low | Unusual requests at the API proxy | frontend | Draft | to be filed | private draft |
| S-40 | Low | The end of a session | frontend | Draft | to be filed | private draft |
| S-41 | Low | Data left in the browser | frontend | Draft | to be filed | private draft |
| S-42 | Low | Links in emails | frontend | Draft | to be filed | private draft |
| S-43 | Info | Server-side requests | frontend | Draft | to be filed | private draft |
| S-44 | Low | Logging of authentication events | frontend | Draft | to be filed | private draft |
| S-45 | Medium | A read gets no answer while the backend cannot renew the session | frontend | Filed | #467 | — |
| S-46 | Low | A page writes into an organization it does not show | frontend | Filed | #468 | — |
| S-47 | Low | One wrong password counts twice | frontend | Filed | #469 | — |
| S-48 | Info | The log form has no upper limit | frontend | Filed | #470 | — |
| S-49 | Info | `base-uri` is `'self'`, not `'none'` | frontend | Draft | to be filed | — |
| S-50 | Info | Two of Next's own content types have no charset | frontend | Draft | to be filed | — |
| S-51 | Info | A password of 64 characters may be too long in bytes | backend | Draft | to be filed | — |
| S-52 | Info | Documents leave out what the standard asks for | repo owner | Draft | to be filed | — |
| S-53 | Low | An install script runs unless it is listed, and Alpine packages float | — | Accepted | ADR-0019, ADR-0071 | — |
| S-54 | Info | Revival changes state on a `GET` | — | Accepted | none: see the log | — |

## Carried over

| S | Severity | What is left | Waits on |
| --- | --- | --- | --- |
| S-08 | Low | Provenance for the production image | #194 |
| S-24 | Low | `info` and `warn` lines shipped off the host | #194 |
| S-35 | Info | TLS at the reverse proxy | #194 |
