# Run a security audit

A security audit is a dated run that grades one commit of `dev` against a pinned standard and
leaves a folder of linked records under `docs/internal/audits/security/audit-<YYYY-MM-DD>/`. The
program's basis and its standing choices are in
[`decisions.md`](../../internal/audits/security/decisions.md); the
[2026-11-28 run](../../internal/audits/security/audit-2026-11-28/) is the worked example.

## Automated scans, every day

```bash
npm run security:scan        # lint + lint:css + the production audit
npm run security:audit       # npm audit --omit=dev --audit-level=high
npm run security:audit:full  # npm audit --audit-level=high, every dependency
```

`security:scan` runs in CI on every push and pull request as the `security` job, alongside a
gitleaks `secret-scan`. It blocks on production dependencies only; `security:audit:full` runs
nightly in the `dependency-audit` workflow, where an advisory in development tooling surfaces
([ADR-0023](../../explanation/decisions/adr-0023-pull-requests-block-on-production-advisories-only.md)).
What the audits report below the gate still has a deadline, set by severity in
[`SECURITY.md`](../../../SECURITY.md#dependency-advisories)
([ADR-0067](../../explanation/decisions/adr-0067-dependency-advisories-are-fixed-within-a-set-time-per-severity.md)).
A dated run does not replace these; it grades what they cannot see.

## Before you start

- **An issue.** The run is a task like any other (ADR-0044): open one from the Task form, with the
  basis, the scope and the acceptance criteria. #217 is the template.
- **The basis.** Read the program's D-01 (OWASP ASVS 5.0.0 Level 2, ranked by the OWASP Top
  10:2025, with NIST CSF 2.0 and SLSA v1.0 appendices). If the standard has a newer release, record
  the change as a new decision entry before grading anything.
- **The reporting route.** Private vulnerability reporting must be on
  (`gh api repos/<owner>/<repo>/private-vulnerability-reporting`), so that `SECURITY.md` works
  before the run writes anything down.
- **The audited commit.** Pick one commit of `dev`, write its full SHA at the top of every file,
  and cite every `file:line` at that commit. `dev` moving on during the run does not change a row.

## The six phases

Branch once, off `dev` (`docs/<N>-security-audit-<YYYY-MM-DD>`), and commit each phase as it ends.
Do not push until phase 6.

| Phase             | Produces                                                       | What to do                                                                                                                                          |
| ----------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Basis          | `security-audit-plan.md`, entries in `decisions.md`            | Pin every source by tag or commit; list the trust boundaries; set the grades and severities                                                         |
| 2. Threat model   | `threat-model.md`                                              | A Mermaid data-flow diagram, then STRIDE per trust boundary. Each row not Mitigated gets a `T-NN`                                                   |
| 3. Control matrix | `control-matrix.md`                                            | One row per Level 1 and Level 2 requirement, graded at the audited commit, with `file:line`, the ADR, and what enforces it or "nothing enforces it" |
| 4. Probes         | `probe-log.md`                                                 | Dynamic checks of the production image; see below                                                                                                   |
| 5. Findings       | `findings-log.md`, `remediation-tracker.md`, drafts in `.git/` | One `S-NN` per open threat, with a Top 10 category and a severity; issue and advisory drafts                                                        |
| 6. Close          | the gates, the pointers                                        | Run the gates on the audited commit; point the program at the run; review; push and open the pull request                                           |

Count the requirements from the pinned standard by script, and recount the matrix totals by script
whenever a grade changes. The totals are the first thing a reader checks.

## Probe the image as production serves it

- Build the production image from a worktree at the audited commit, with production-like build
  arguments: a public origin that differs from the bind address catches the class of bug that
  #218 fixed.
- Send every request with the headers the reverse proxy sets: `Host`, `X-Forwarded-Host`,
  `X-Forwarded-Proto: https` and `X-Forwarded-For`. Probes that test forging send altered values on
  top.
- Run probes that need a backend against lakira-backend's local stack, and record its release.
- Scan the image with Trivy, pinned by digest and run through Docker (D-02). Docker Desktop does not
  share `/private/tmp`: pass the image archive through a named volume.
- Adapt each procedure from a pinned source and cite it, skill and commit, in the probe log. Never
  install or run a third-party skill as published.

## Keep unfixed security findings private

This folder is public. For a security weakness that is not fixed:

- The run's files record its class, its severity, its status and its Top 10 category, nothing more.
  No mechanism, no affected endpoint behaviour, no `file:line` of the defect, no CWE.
- The neighbouring text leaks too: a row that says what the code does next to a withheld finding,
  a contrast such as "X is capped" beside a Not met for Y, or an earlier phase's observation that
  the finding's id now confirms. Read those as an attacker would.
- The evidence and the reproduction go to `.git/ADVISORY-<N>-<slug>.md`, which is never committed.
- The withheld wording must not survive in the branch's history either. Fold the run's commits
  before the first push if an earlier one held it.

## File the findings through the owner

- **A finding that is not a security problem** gets an issue draft in `.git/`, grouped with the
  others one fix pull request would close (the register's D-02).
- **A security finding** gets a private advisory draft, created as a draft repository advisory
  through `gh api -X POST repos/<owner>/<repo>/security-advisories`, and a public placeholder issue
  that names its class only (D-04).
- **Labels** follow D-04: High `sev:P1`, Medium `sev:P2`, Low `sev:P3`, Info none. A High or
  Medium security finding is `tier:3`; every Low and Info finding is `tier:5`. Any other tier comes
  from the register's D-01.
- Nothing is filed without the owner's confirmation. Write the issue numbers into the remediation
  tracker once they exist.

## Run the gates on the audited commit

Run every gate in CI's order on the audited commit, with the Node version its `.nvmrc` pins, and
record each by name with its exit code in the findings log. `security:audit`, `security:audit:full`
and `api:spec:check` read state outside the repository, so record the date they ran: a failure there
can be news published after the audited commit, not a fault in it.

## Never reformat an audit record

Files under `docs/internal/audits/security/**` are structured records. Condensing, reflowing, or
"tidying" them destroys required detail, and the rule is enforced in
`.claude/rules/documentation.md`. Prior runs are immutable; a re-audit is a new folder.

## What the app already does

Worth knowing before auditing, so you test the right things:

- The session token is an httpOnly cookie (`__Host-lakira_token`), never readable from JavaScript, and the
  refresh token another (`__Secure-lakira_refresh`, `Path=/api`).
- All backend traffic goes through `/api/proxy/[...path]`, which attaches the `Authorization`
  header server-side.
- Proxy auth is **deny-by-default** (`PUBLIC_API_PATHS` in `src/lib/auth-paths.ts`). Check that
  anything added there is genuinely unauthenticated in the OpenAPI contract.
- Every page gets a Content Security Policy with a nonce made for that response, from
  `src/proxy.ts` and `src/lib/csp.ts` (ADR-0026). `next.config.ts` sets HSTS, Referrer-Policy,
  Permissions-Policy, X-Frame-Options and nosniff, and a static policy for paths that serve no
  page. Violations are reported to `/api/security/csp-report`.

## Related

- [`../../internal/audits/security/`](../../internal/audits/security/) — the program, its
  decisions and every run
- [`../../../.claude/rules/security.md`](../../../.claude/rules/security.md)
- [`../../../SECURITY.md`](../../../SECURITY.md) — the reporting route and the known gaps
