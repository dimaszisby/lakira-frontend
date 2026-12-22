# ADR-0067 - Dependency advisories are fixed within a set time per severity

- **Status:** Proposed
- **Date:** 2026-12-22
- **Related:** ADR-0023 (pull requests block on production advisories only)
- **Origin:** issue #271; security audit 2026-11-28, finding S-25

---

## Context

ADR-0023 makes the pull request gate fail on a high or critical advisory in a production
dependency, and the nightly `dependency-audit` workflow fail on one anywhere in the tree. That
decides what blocks a merge. It says nothing about how long anything below high may stay, or
how long a high advisory in development tooling may stay, so a moderate advisory could sit
forever without breaking a rule. The 2026-11-28 audit graded ASVS 15.1.1 Partial for that
reason (S-25).

Some advisories have no fix that can be taken without `npm audit fix --force`, an `overrides`
entry or a major version change; on 2026-12-20 the jest packages carried a moderate `glob`
advisory whose only suggested fix was a breaking change. A deadline needs a rule for those too.

## Decision

Every advisory `npm audit` reports is fixed within a time set by its severity and by whether the
package ships to production. The clock starts when the audit first reports it on `dev`, from the
pull request gate or the nightly run.

| Severity | Production dependencies | Development dependencies                              |
| -------- | ----------------------- | ----------------------------------------------------- |
| Critical | 7 days                  | 30 days                                               |
| High     | 14 days                 | 30 days                                               |
| Moderate | 30 days                 | at the next routine dependency update, within 90 days |
| Low      | 90 days                 | at the next routine dependency update, within 90 days |

The gates do not change: ADR-0023 still decides what fails a pull request. The table sets when
the rest must be gone.

When no fix can be taken without `--force`, an `overrides` entry or a major version change, the
advisory is a risk accepted until a set date, not a gap kept for good. It gets one issue,
labelled `state:upstream`, naming the advisory, the dependency path, why the fix cannot be taken
and a review date, counted from the day the issue is filed, no later than the deadline. The clock
stops until a compatible fix ships. A high or critical one in a production dependency still fails
every pull request (ADR-0023); the issue records how merges proceed meanwhile, which is the
maintainer's decision, not a standing exception. At the
review date the issue is checked again: a fix that has shipped is taken; otherwise the issue gets
a new date and a line saying why.

`SECURITY.md` states the table for reporters and forks.

## Options considered

- **Stricter times** (production critical 2 days, high 7, moderate 14, low 30). Rejected: one
  maintainer, and a high advisory in production already fails every pull request, so the gate
  forces the urgent case anyway.
- **Looser times** (production critical and high 14 days, moderate 60, low 180, development best
  effort). Rejected: "best effort" is the state S-25 recorded.
- **Record an unfixable advisory in `docs/reference/known-gaps.md`.** Rejected: that file holds gaps
  kept by decision and not revisited. An unfixable advisory is waiting on someone else, needs a date
  to look again, and belongs with the other issues that wait on others (`state:upstream`).

## Consequences

- A moderate or low advisory in production now has a deadline, as a high one in development
  tooling does. Nothing enforces it automatically; the nightly run's report and the issue tracker
  are how it is noticed.
- The dates are counted from the first report on `dev`. GitHub keeps workflow logs for 90 days by
  default, and a moderate or low advisory does not turn a run red, so the pull request that fixes
  an advisory, or its issue, states the date it was first reported.
- Each unfixable advisory adds one issue. A burst from one dependency path may share one issue
  that lists every advisory on it.

## References

- `SECURITY.md`, section "Dependency advisories"
- [ADR-0023](./adr-0023-pull-requests-block-on-production-advisories-only.md)
- `docs/internal/audits/security/audit-2026-11-28/findings-log.md`, S-25
