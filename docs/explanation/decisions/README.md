# Architecture decision records

One decision per file, numbered globally and ordered by the date the decision was made.
Format: [Nygard ADR](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions).

## Reading these

- **Status is the first thing to check.** `Proposed` means the decision was written down but is
  **not implemented** — do not assume the code matches it. ADR-0047 to ADR-0050 are `Proposed`, until the deploy of #194.
- **Records are immutable.** A decision that no longer holds is superseded by a new record, not
  edited. The `Related` line links the pair in both directions — see ADR-0001 and ADR-0002.
- **`Origin` points at where the decision was made.** ADR-0001…0014 come from the kit under
  [`../../internal/initiatives/components-overhaul/`](../../internal/initiatives/components-overhaul/),
  whose `decisions.md` remains the full working log. Later records link their own origin.
- **Dates are decision dates, not file dates.** ADR-0001…0014 carry the dates the kit settled them
  (February and March 2026); the files themselves entered git on 2026-08-22 (`b74ab2c`, the move to
  this structure). Use `git log --follow` on a file for when it was written down.
- **The `Origin` column is deliberately mixed.** Kit-local decisions were numbered `ADR-NNN` inside
  their own kit until 2026-09-20, which is what the existing values record; from that date a kit
  numbers them `D-NN`, so new rows read `D-03`. The old values were correct when written and are
  immutable — **do not "tidy" the column into one style.** A mixed column is what a convention
  change looks like afterwards, not an inconsistency. See
  [`.claude/rules/documentation.md`](../../../.claude/rules/documentation.md) § Decisions and ADRs.

## Records

| №                                                                                                        | Decision                                                                                       | Status         | Date       | Origin                              |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------- | ---------- | ----------------------------------- |
| [ADR-0001](./adr-0001-button-consolidation-and-primarybutton-deprecation-window.md)                      | Button consolidation and PrimaryButton deprecation window                                      | **Superseded** | 2026-02-13 | `ADR-003`                           |
| [ADR-0002](./adr-0002-immediate-primarybutton-removal.md)                                                | Immediate PrimaryButton removal                                                                | Accepted       | 2026-02-13 | `ADR-004`                           |
| [ADR-0003](./adr-0003-standardize-on-formfield-and-remove-fieldshell.md)                                 | Standardize on FormField, remove unused FieldShell                                             | Accepted       | 2026-02-13 | `ADR-005`                           |
| [ADR-0004](./adr-0004-colorfield-tokenization-and-hex-contract.md)                                       | ColorField tokenization and hex contract hardening                                             | Accepted       | 2026-02-14 | `ADR-007`                           |
| [ADR-0005](./adr-0005-pagination-contract-and-accessibility-guardrails.md)                               | Pagination contract rebuild and accessibility guardrails                                       | Accepted       | 2026-02-14 | `ADR-008`                           |
| [ADR-0006](./adr-0006-card-primitive-contract.md)                                                        | Card primitive contract hardening                                                              | Accepted       | 2026-02-14 | `ADR-010`                           |
| [ADR-0007](./adr-0007-table-contract-and-row-interaction-guardrails.md)                                  | Table contract and row-interaction guardrails                                                  | Accepted       | 2026-02-15 | `ADR-011`                           |
| [ADR-0008](./adr-0008-visualization-url-state-sync.md)                                                   | Visualization URL-state sync hardening                                                         | Accepted       | 2026-02-15 | `ADR-012`                           |
| [ADR-0009](./adr-0009-select-listbox-trigger-semantics.md)                                               | Select listbox trigger semantics and keyboard hardening                                        | **Superseded** | 2026-02-15 | `ADR-015`                           |
| [ADR-0010](./adr-0010-modal-focus-management-and-close-behaviour.md)                                     | Modal focus management and close-behaviour hardening                                           | **Superseded** | 2026-02-15 | `ADR-016`                           |
| [ADR-0011](./adr-0011-sort-controls-and-skeleton-naming.md)                                              | Sort controls and skeleton naming standardization                                              | Accepted       | 2026-02-16 | `ADR-021`                           |
| [ADR-0012](./adr-0012-closure-gates-and-the-tier-test-minimum.md)                                        | Closure gates and the tier test minimum                                                        | Accepted       | 2026-02-18 | `ADR-023`                           |
| [ADR-0013](./adr-0013-visualization-url-driven-state-source.md)                                          | Visualization URL-driven state source                                                          | Accepted       | 2026-03-02 | `ADR-053`                           |
| [ADR-0014](./adr-0014-modal-shared-scroll-lock-coordination.md)                                          | Modal shared scroll-lock coordination                                                          | **Superseded** | 2026-03-12 | `ADR-062`                           |
| [ADR-0015](./adr-0015-cache-keys-are-organization-scoped.md)                                             | Cache keys are organization-scoped                                                             | Accepted       | 2026-08-29 | `ADR-004`                           |
| [ADR-0016](./adr-0016-ui-primitives-conventions-ariakit-and-centralised-styling.md)                      | UI primitives: conventions, Ariakit, centralised styling                                       | Accepted       | 2026-09-11 | todo                                |
| [ADR-0017](./adr-0017-accept-the-button-contrast-deviations.md)                                          | Accept the Button contrast deviations                                                          | Accepted       | 2026-09-20 | `D-03`                              |
| [ADR-0018](./adr-0018-node-24-runtime-pinned-in-nvmrc.md)                                                | Node 24 runtime, pinned once in `.nvmrc`                                                       | Accepted       | 2026-09-25 | todo                                |
| [ADR-0019](./adr-0019-dependency-install-scripts-are-opt-in.md)                                          | Dependency install scripts are opt-in                                                          | Accepted       | 2026-09-25 | todo                                |
| [ADR-0020](./adr-0020-changing-organization-reloads-the-document.md)                                     | Changing the active organization reloads the document                                          | Accepted       | 2026-09-28 | `D-02`                              |
| [ADR-0021](./adr-0021-tanstack-query-floor-at-the-observer-reattach-fix.md)                              | TanStack Query's floor is the observer-reattach fix                                            | Accepted       | 2026-09-29 | todo                                |
| [ADR-0022](./adr-0022-browser-accessibility-checks-with-cypress-axe.md)                                  | Browser accessibility checks through `cypress-axe`, `axe-core` pinned                          | Accepted       | 2026-09-29 | `D-02`                              |
| [ADR-0023](./adr-0023-pull-requests-block-on-production-advisories-only.md)                              | Pull requests block on production advisories; nightly audits all                               | Accepted       | 2026-10-02 | `D-01`                              |
| [ADR-0024](./adr-0024-sentry-on-the-server-only.md)                                                      | Error monitoring is Sentry, running on the server only                                         | Accepted       | 2026-10-04 | `D-01`                              |
| [ADR-0025](./adr-0025-the-proxy-sets-the-session-cookie.md)                                              | The proxy sets the session cookie; the token never reaches the browser                         | Accepted       | 2026-10-05 | `D-01`                              |
| [ADR-0026](./adr-0026-script-runs-by-nonce.md)                                                           | Script runs by per-request nonce; the policy no longer allows inline script                    | Accepted       | 2026-10-05 | `D-01`                              |
| [ADR-0027](./adr-0027-log-entries-are-scrubbed-in-the-logger.md)                                         | Log entries are scrubbed in the logger, before any sink sees them                              | Accepted       | 2026-10-06 | `D-01`                              |
| [ADR-0028](./adr-0028-raw-html-is-banned-by-lint.md)                                                     | The app renders no raw HTML; lint bans it and no sanitiser is installed                        | Accepted       | 2026-10-07 | `D-01`                              |
| [ADR-0029](./adr-0029-the-servers-console-error-output-is-scrubbed.md)                                   | The server's `console.error` output is scrubbed                                                | Accepted       | 2026-10-11 | —                                   |
| [ADR-0030](./adr-0030-inline-style-stays-allowed.md)                                                     | Inline style stays allowed; what CSS may fetch is what is guarded                              | Accepted       | 2026-10-14 | —                                   |
| [ADR-0031](./adr-0031-fonts-are-self-hosted.md)                                                          | Fonts are self-hosted; CSP names no font host; superseded in part by ADR-0051                  | Accepted       | 2026-10-16 | —                                   |
| [ADR-0032](./adr-0032-a-dialog-that-is-the-page-titles-it-with-an-h1.md)                                 | A dialog that is the whole page titles it with an `h1`                                         | Accepted       | 2026-10-20 | `D-01` (page-headings)              |
| [ADR-0033](./adr-0033-sign-out-lives-on-the-account-page-below-lg.md)                                    | Below `lg`, signing out lives on the account page; the mobile drawer is gone                   | Accepted       | 2026-10-21 | `D-01` (mobile-sign-out)            |
| [ADR-0034](./adr-0034-the-proxy-forwards-only-the-error-keys-the-frontend-reads.md)                      | The proxy forwards only the error keys the frontend reads                                      | Accepted       | 2026-10-21 | `D-01` (proxy-error-body-allowlist) |
| [ADR-0035](./adr-0035-a-list-picks-table-or-cards-in-css-at-sm.md)                                       | A list picks table or cards in CSS, at `sm`                                                    | Accepted       | 2026-10-21 | `D-01` (list-variant-breakpoint)    |
| [ADR-0036](./adr-0036-ci-runs-its-jobs-in-parallel-behind-a-gate.md)                                     | CI runs its jobs in parallel, behind a gate; superseded in part by ADR-0038                    | Accepted       | 2026-10-21 | `D-01` (ci-in-parallel)             |
| [ADR-0037](./adr-0037-a-clickable-row-is-named-by-its-caller.md)                                         | A clickable table row is named by its caller                                                   | Accepted       | 2026-10-22 | `D-01` (table-row-accessible-name)  |
| [ADR-0038](./adr-0038-e2e-builds-the-app-itself.md)                                                      | E2E builds the app itself; supersedes ADR-0036 in part                                         | Accepted       | 2026-10-22 | `D-01` (build-inside-e2e)           |
| [ADR-0039](./adr-0039-dev-is-protected-by-a-ruleset.md)                                                  | `dev` is protected by a ruleset that requires "CI passed"                                      | Accepted       | 2026-10-22 | `D-01` (dev-ruleset)                |
| [ADR-0040](./adr-0040-a-category-chip-is-an-opaque-tint-on-a-fixed-base.md)                              | A category chip is an opaque tint on a fixed base                                              | Accepted       | 2026-10-23 | `D-01` (category-chip-contrast)     |
| [ADR-0041](./adr-0041-main-is-reset-onto-dev-and-protected-by-a-release-gate.md)                         | `main` is reset onto `dev` and protected by a release gate                                     | Accepted       | 2026-10-23 | `D-01` (main-release-branch)        |
| [ADR-0042](./adr-0042-open-work-moves-to-github-issues.md)                                               | Open work moves to GitHub Issues, with the tracker kept as code                                | Accepted       | 2026-10-24 | `D-01` (tracker-as-code)            |
| [ADR-0043](./adr-0043-the-frontend-moves-to-zod-4.md)                                                    | The frontend moves to zod 4                                                                    | Accepted       | 2026-10-24 | `D-01` (zod-4-upgrade)              |
| [ADR-0044](./adr-0044-every-task-starts-from-an-issue.md)                                                | Every task starts from an issue; a kit only for two days or more                               | Accepted       | 2026-10-25 | `D-01` (open-work-to-issues)        |
| [ADR-0045](./adr-0045-releases-are-versioned-on-dev-and-tagged-on-main.md)                               | Releases are versioned on `dev` and tagged on `main`                                           | Accepted       | 2026-10-27 | #174 (no kit)                       |
| [ADR-0046](./adr-0046-signed-in-routes-are-measured-against-a-backend-built-in-the-job.md)               | Signed-in routes are measured against a backend built in the job                               | Accepted       | 2026-11-06 | #176 (no kit)                       |
| [ADR-0047](./adr-0047-the-frontend-runs-on-the-backends-vps.md)                                          | The frontend runs as a container on the backend's VPS                                          | Proposed       | 2026-11-08 | #155 (no kit)                       |
| [ADR-0048](./adr-0048-the-production-image-is-built-per-environment.md)                                  | The production image is built per environment and smoke-tested in CI                           | Proposed       | 2026-11-08 | #160 (no kit)                       |
| [ADR-0049](./adr-0049-the-proxy-forwards-the-client-address-the-reverse-proxy-reported.md)               | The proxy forwards the client address the reverse proxy reported                               | Proposed       | 2026-11-08 | #162 (no kit)                       |
| [ADR-0050](./adr-0050-server-side-calls-carry-the-browsers-address-and-reach-the-proxy-on-loopback.md)   | Server-side calls carry the browser's address and reach the proxy on loopback                  | Proposed       | 2026-11-10 | #199 (no kit)                       |
| [ADR-0051](./adr-0051-fonts-are-built-from-committed-files.md)                                           | Fonts are built from committed files; supersedes ADR-0031 in part                              | Accepted       | 2026-11-12 | #201 (no kit)                       |
| [ADR-0052](./adr-0052-a-bootstrapped-fork-is-checked-on-every-pull-request.md)                           | A bootstrapped fork is checked on every pull request                                           | Accepted       | 2026-11-24 | #219 (no kit)                       |
| [ADR-0053](./adr-0053-confirm-email-change-is-a-public-proxy-path.md)                                    | `auth/confirm-email-change` is proxied without a session                                       | Accepted       | 2026-11-27 | #234 (no kit)                       |
| [ADR-0054](./adr-0054-a-refresh-the-backend-cannot-answer-keeps-the-session.md)                          | A refresh the backend cannot answer keeps the session                                          | Accepted       | 2026-11-27 | #220 (no kit)                       |
| [ADR-0055](./adr-0055-the-proxy-caps-a-request-body-at-the-backends-limit.md)                            | The proxy caps a request body at the backend's limit                                           | Accepted       | 2026-12-04 | #250 (no kit)                       |
| [ADR-0056](./adr-0056-state-changing-requests-must-come-from-the-apps-origin.md)                         | State-changing requests must come from the app's origin                                        | Accepted       | 2026-12-07 | #251 (no kit)                       |
| [ADR-0057](./adr-0057-the-proxy-relays-no-cors-policy.md)                                                | The proxy relays no CORS policy                                                                | Accepted       | 2026-12-07 | #252 (no kit)                       |
| [ADR-0058](./adr-0058-every-form-posts.md)                                                               | Every form posts                                                                               | Accepted       | 2026-12-08 | #253 (no kit)                       |
| [ADR-0059](./adr-0059-the-proxy-writes-its-own-forwarded-and-caching-headers.md)                         | The proxy writes its own forwarded and caching headers                                         | Accepted       | 2026-12-08 | #255 (no kit)                       |
| [ADR-0060](./adr-0060-the-runtime-image-carries-no-node-package-manager-and-cannot-rewrite-its-files.md) | The runtime image carries no Node package manager and cannot rewrite its own files             | Accepted       | 2026-12-09 | #256 (no kit)                       |
| [ADR-0061](./adr-0061-ci-scans-the-production-image-and-publishes-its-sbom.md)                           | CI scans the production image and publishes its SBOM; provenance waits for the deploy pipeline | Accepted       | 2026-12-09 | #258 (no kit)                       |
| [ADR-0062](./adr-0062-the-session-cookies-carry-host-and-secure-name-prefixes.md)                        | The session cookies carry `__Host-` and `__Secure-` name prefixes                              | Accepted       | 2026-12-09 | #261 (no kit)                       |
| [ADR-0063](./adr-0063-log-lines-carry-a-keyed-actor-where-the-token-is-checked.md)                       | Log lines carry a keyed actor, where the token is checked                                      | Accepted       | 2026-12-12 | kit `security-logging` (#270)       |
| [ADR-0064](./adr-0064-the-proxy-mints-the-request-id-it-sends-the-backend.md)                            | The proxy mints the request id it sends the backend                                            | Accepted       | 2026-12-12 | kit `security-logging` (#270)       |
| [ADR-0065](./adr-0065-a-page-restored-from-the-back-forward-cache-reloads.md)                            | A signed-in page restored from the back-forward cache reloads                                  | Accepted       | 2026-12-14 | #286                                |
| [ADR-0066](./adr-0066-the-proxy-sends-the-backend-only-the-refresh-cookie-an-operation-takes.md)         | The proxy sends the backend only the refresh cookie an operation takes                         | Accepted       | 2026-12-20 | #305                                |
| [ADR-0067](./adr-0067-dependency-advisories-are-fixed-within-a-set-time-per-severity.md)                 | Dependency advisories are fixed within a set time per severity                                 | Accepted       | 2026-12-22 | #271                                |
| [ADR-0068](./adr-0068-the-hop-to-the-backend-uses-tls-unless-the-backend-is-on-a-private-host.md)        | The hop to the backend uses TLS unless the backend is on a private host                        | Accepted       | 2026-12-22 | #268                                |
| [ADR-0069](./adr-0069-the-jest-environment-runs-on-an-overridden-parse5.md)                              | The Jest environment runs on an overridden parse5                                              | Accepted       | 2026-12-23 | #312                                |
| [ADR-0070](./adr-0070-claude-commits-and-opens-pull-requests.md)                                         | Claude commits and opens pull requests; each kind of bug has its own flow (amends ADR-0044)    | Accepted       | 2026-12-23 | #318                                |
| [ADR-0071](./adr-0071-the-production-base-image-is-pinned-by-digest.md)                                  | The production base image is pinned by version and digest (amends ADR-0048)                    | Accepted       | 2026-12-24 | #257 (no kit)                       |
| [ADR-0072](./adr-0072-dependabot-opens-npm-security-fixes-and-routine-bumps-stay-manual.md)              | Dependabot opens npm security fixes; routine bumps stay manual (amends ADR-0023)               | Accepted       | 2026-12-24 | #260 (no kit)                       |
| [ADR-0073](./adr-0073-the-session-operations-get-the-refresh-cookie.md)                                  | The two session operations that read the refresh cookie are sent it (amends ADR-0066)          | Accepted       | 2026-12-24 | #263 (no kit)                       |
| [ADR-0074](./adr-0074-the-confirmation-page-reads-the-session-cookies-presence.md)                       | The email confirmation page chooses where to go next by whether a session cookie is present    | Accepted       | 2026-12-25 | #331 (no kit)                       |
| [ADR-0075](./adr-0075-a-refresh-carries-the-browsers-user-agent.md)                                      | A refresh carries the browser's User-Agent (extends ADR-0050)                                  | Accepted       | 2026-12-25 | #334 (no kit)                       |
| [ADR-0076](./adr-0076-a-page-of-a-list-starts-where-the-page-before-it-ends.md)                          | A page of a list starts where the page before it ends                                          | Accepted       | 2026-12-25 | #358 (no kit)                       |
| [ADR-0077](./adr-0077-only-the-request-layer-sends-a-failed-request-again.md)                            | Only the request layer sends a failed request again                                            | Accepted       | 2026-12-26 | #359 (no kit)                       |
| [ADR-0078](./adr-0078-a-button-that-may-hold-the-focus-is-not-disabled.md)                               | A button that may hold the focus is not disabled                                               | Accepted       | 2026-12-26 | #360 (no kit)                       |
| [ADR-0079](./adr-0079-a-deletion-leaves-the-page-of-what-is-gone.md)                                     | A deletion leaves the page of what is gone                                                     | Accepted       | 2026-12-26 | #388 (no kit)                       |
| [ADR-0080](./adr-0080-text-in-the-category-field-is-not-dropped.md)                                      | Text in the Category field is not dropped                                                      | Accepted       | 2026-12-26 | #401 (no kit)                       |
| [ADR-0081](./adr-0081-a-form-keeps-the-focus-while-it-saves.md)                                          | A form keeps the focus while it saves                                                          | Accepted       | 2026-12-27 | #385 (no kit)                       |
| [ADR-0082](./adr-0082-a-dialog-opened-by-its-address-closes-to-its-page.md)                              | A dialog opened by its address closes to its page                                              | Accepted       | 2026-12-27 | #392 (no kit)                       |
| [ADR-0083](./adr-0083-a-list-keeps-its-height-until-the-answer-is-in.md)                                 | A list keeps its height until the answer is in                                                 | Accepted       | 2026-12-27 | #395 (no kit)                       |
| [ADR-0084](./adr-0084-a-page-behind-a-dialog-keeps-its-own-address.md)                                   | A page behind a dialog keeps its own address                                                   | Accepted       | 2026-12-27 | #409 (no kit)                       |
| [ADR-0085](./adr-0085-a-list-search-follows-the-address.md)                                              | A list's search follows the address, and waits for a press                                     | Accepted       | 2026-12-27 | #416, #414 (no kit)                 |
| [ADR-0086](./adr-0086-a-dialog-is-left-once.md)                                                          | A dialog is left once                                                                          | Accepted       | 2026-12-27 | #413 (no kit)                       |
| [ADR-0087](./adr-0087-a-refusal-is-told-wherever-the-user-is.md)                                         | A refusal is told wherever the user is by then                                                 | Accepted       | 2026-12-27 | #420, #407 (no kit)                 |
| [ADR-0088](./adr-0088-a-page-tells-a-refusal-too.md)                                                     | A page tells a refusal too, and a card always in the message                                   | Accepted       | 2026-12-28 | #423 (no kit)                       |
| [ADR-0089](./adr-0089-signing-in-loads-the-next-page-anew.md)                                            | Signing in loads the next page anew, in the form's place                                       | Accepted       | 2026-12-28 | #427, #410 (no kit)                 |
| [ADR-0090](./adr-0090-a-page-offers-what-the-users-role-allows.md)                                       | A page offers what the user's role allows, and the backend decides                             | Accepted       | 2026-12-28 | #424 (no kit)                       |
| [ADR-0091](./adr-0091-a-removed-person-is-told-why-their-session-ended.md)                               | Someone who was removed is told why their session ended                                        | Accepted       | 2026-12-29 | #426 (no kit)                       |
| [ADR-0092](./adr-0092-typed-text-outlives-a-refresh.md)                                                  | Typed text outlives a refresh of the page                                                      | Accepted       | 2027-01-01 | #421 (no kit)                       |
| [ADR-0093](./adr-0093-a-response-is-kept-only-in-tanstack-query.md)                                      | A response is kept only in TanStack Query                                                      | Accepted       | 2027-01-02 | #472 (no kit)                       |

## Where the other decisions went

The components-overhaul kit logged **76 entries**, all numbered `ADR-001`…`ADR-076` inside that one
initiative. Fourteen were genuine architecture decisions and became the records above, renumbered by
original decision date so the registry reads as a timeline.

The other 62 stayed in the kit. They fall into two groups:

- **Coordination decisions** — the tracking structure, the phasing model. They mean nothing outside
  the initiative that made them.
- **Per-component hardening and test-coverage completions** — "SearchInput escape-clear guard for
  IME composition", "SegmentedControl sequential same-target emit deduping", "MetricForm
  update-failure and prop-reset stability coverage". These record that a specific bug was fixed and
  covered. They are valuable history, but they do not constrain how the system is built, and
  promoting all of them would bury the fourteen that do.

The full log remains at
[`../../internal/initiatives/components-overhaul/decisions.md`](../../internal/initiatives/components-overhaul/decisions.md).

## Adding one

Take the next free number — the highest in the Records table above, plus one — copy the shape
of an existing record, and open with `Status: Proposed`. **Derive from that table; never restate
it.** A count or a next-number written out by hand is correct once and silently wrong afterwards,
because nobody recounts a header they are not editing — which is why this file no longer carries a
record tally. Flip it to `Accepted` in the same PR
that implements it. A registry full of stale `Proposed` entries is worse than no registry, because
readers cannot tell intent from fact.

A decision made inside an initiative kit starts life in that kit's `decisions.md` as a `D-NN` entry.
Promote it here only if it would still matter to someone who never saw the initiative, and leave a
pointer behind. A promotion therefore reads `D-03 → ADR-NNNN`, and the new row's `Origin` cell
carries the `D-NN`.
See [`../documentation-standards.md`](../documentation-standards.md).
