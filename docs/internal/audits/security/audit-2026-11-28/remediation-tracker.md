# Security audit 2026-11-28 — Remediation tracker

- **Findings:** the [findings log](findings-log.md) describes each `S-NN`; this file tracks who
  fixes it and where.
- **Ranking:** the issue's labels rank it ([D-04](../decisions.md)); this file does not.
- **Disclosure:** S-01 to S-04 are tracked by a public placeholder issue and a private advisory.
  Nothing here describes them beyond their class.
- **Owner:** `frontend` is a pull request to this repository; `backend` waits on lakira-backend;
  `repo owner` is a setting or a policy only the repository's owner can change.

## Statuses

| Status | Means |
| --- | --- |
| Draft | The issue or advisory is drafted and not filed |
| Filed | The issue is open; no fix has merged |
| Fixed | The fix has merged. For S-01 to S-04 the advisory is then published; the next dated run confirms each fix |
| Accepted | Recorded with its reason; no fix is planned |

## Tracker

| S | Severity | Title | Owner | Status | Issue | Advisory |
| --- | --- | --- | --- | --- | --- | --- |
| S-01 | High | Resource exhaustion at the API proxy | frontend | Fixed | #250 | private draft |
| S-02 | Medium | Cross-site request forgery | frontend | Fixed | #251 | private draft |
| S-03 | Medium | CORS at the API proxy | frontend | Fixed | #252 | private draft |
| S-04 | Medium | Sensitive data in URLs | frontend | Fixed | #253 | private draft |
| S-05 | Low | Vulnerable packages in the runtime image | frontend | Fixed | #256 | — |
| S-06 | Low | The runtime user owns the app's files | frontend | Fixed | #256 | — |
| S-07 | Low | Base image by tag, not digest | repo owner | Fixed | #257 (ADR-0071) | — |
| S-08 | Low | No image scan, SBOM or provenance | frontend | Filed | #258 (scan and SBOM, ADR-0061), #194 (provenance) | — |
| S-09 | Low | No workflow-level token permissions in `test.yml` | frontend | Fixed | #259 | — |
| S-10 | Low | Checkouts keep their credentials | frontend | Fixed | #259 | — |
| S-11 | Low | Dependabot security updates off; no npm entry | repo owner | Fixed | #260 (ADR-0072) | — |
| S-12 | Low | Secret scanning, validity checks and push protection off | repo owner | Fixed | #260 (validity checks are not available, below) | — |
| S-13 | Low | Code scanning not configured | repo owner | Fixed | #260 | — |
| S-14 | Low | Cookie names without prefixes | frontend | Fixed | #261 | — |
| S-15 | Low | Passwords may be 6 characters | backend | Fixed | #263 (lakira-backend #467) | — |
| S-16 | Low | No change-password form | frontend | Fixed | #262 | — |
| S-17 | Low | No inactivity timeout | backend | Fixed | #263 (lakira-backend #468; corrected below) | — |
| S-18 | Low | No session list | backend, then frontend | Filed | #334 (lakira-backend #469 has shipped) | — |
| S-19 | Low | Sign-out leaves query data in memory | frontend | Fixed | #264, #286 | — |
| S-20 | Low | CSP nonce of 122 bits | frontend | Fixed | #265 | — |
| S-21 | Low | Lint does not forbid dynamic code | frontend | Fixed | #266 | — |
| S-22 | Low | `API_URL` may be plain http | repo owner | Fixed | #268 (ADR-0068) | — |
| S-23 | Low | Auth calls follow redirects | frontend | Fixed | #269 | — |
| S-24 | Low | Logging gaps | frontend | Fixed | #270 (16.4.3 waits on #194) | — |
| S-25 | Low | No remediation time frame below high | repo owner | Fixed | #271 (ADR-0067) | — |
| S-26 | Low | Relayed JSON without `Cache-Control` | frontend | Fixed | #255 | — |
| S-27 | Low | Own JSON without a charset | frontend | Fixed | #255 | — |
| S-28 | Low | Forwarded host and scheme passed through | frontend | Fixed | #255 | — |
| S-29 | Info | `X-Powered-By` on pages | frontend | Fixed | #254 | — |
| S-30 | Info | `TRACE` answers a bare 500 | frontend | Accepted | #254 (refused at the reverse proxy: #194) | — |
| S-31 | Info | No `security.txt` | frontend | Fixed | #254 (expires 2027-12-14) | — |
| S-32 | Info | Username rule not mirrored | frontend | Fixed | #267 | — |
| S-33 | Info | No data classification | repo owner | Fixed | #271 | — |
| S-34 | Low | Inline style allowed by the CSP | — | Accepted | — (ADR-0030) | — |
| S-35 | Info | TLS not provisioned | repo owner | Filed | #194 | — |
| S-36 | Low | Telemetry budget per process | — | Accepted | — (T-09) | — |

## Corrections

- **S-17** says a refresh token stays redeemable for its 30 days whatever the activity. Each refresh
  issued a token with a fresh 30 days, so a session unused for 30 days did end; what was missing was
  an overall limit, and a session in regular use never ended. Since lakira-backend #468 a session
  ends after 14 days unused, or 30 days after its sign-in. The findings log keeps its original text.

## Repository settings (D-03)

[D-03](../decisions.md) records each setting that was off on the audited date. The owner records
the date each is switched on.

| Setting | On 2026-11-28 | Switched on | Finding |
| --- | --- | --- | --- |
| Dependabot alerts | not recorded; off on 2026-12-24 | 2026-12-24 | S-11 |
| Dependabot security updates | disabled | 2026-12-24 | S-11 |
| Secret scanning | disabled | 2026-12-24 | S-12 |
| Secret scanning validity checks | disabled | not available: GitHub offers them only to organization-owned repositories on a paid plan | S-12 |
| Push protection | disabled | 2026-12-24 | S-12 |
| Code scanning default setup | not-configured | 2026-12-24 | S-13 |
| Private vulnerability reporting | enabled the same day (#216) | 2026-11-28 | — |
