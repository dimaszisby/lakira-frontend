# ADR-0072 — Dependabot opens npm security fixes, and routine npm bumps stay manual

- **Status:** Accepted
- **Date:** 2026-12-24
- **Related:** amends [ADR-0023](./adr-0023-pull-requests-block-on-production-advisories-only.md),
  which deferred Dependabot security updates for npm to a separate record; the time limits of
  [ADR-0067](./adr-0067-dependency-advisories-are-fixed-within-a-set-time-per-severity.md) stand
- **Origin:** issue #260, under two days and so without a kit; security audit 2026-11-28, S-11

---

## Context

An npm advisory was noticed in two ways: a high one in production code failed every pull request,
and a high one anywhere failed the nightly run (ADR-0023). Neither opened the fix, and nothing
failed on a moderate or low one, although ADR-0067 sets a time limit for those too. S-11 of the
2026-11-28 audit records the gap: Dependabot security updates were off, and `.github/dependabot.yml`
has no `npm` entry.

The two are separate features. **Security updates** open a pull request when a package in use has a
known vulnerability and a fixed version exists. They are a repository setting and need no entry in
`dependabot.yml`. **Version updates** open one whenever any newer version exists, and are what an
`npm` entry turns on.

## Decision

1. **Dependabot security updates are on,** with the alerts they depend on, since 2026-12-24.
2. **`.github/dependabot.yml` gets no `npm` entry.** Routine npm bumps stay a manual decision.

What blocks a pull request (ADR-0023) and how long an advisory may stay (ADR-0067) do not change.

## Options considered

- **An `npm` entry as well.** Rejected. It adds pull requests every week for ordinary new versions,
  each to be read and merged by one maintainer, and the security fixes arrive without it.
- **An `npm` entry that groups everything into one weekly pull request.** Rejected for now. One
  failing package holds back the rest of the group, and the routine update is already done by hand
  when it is wanted. It is the first thing to try if packages fall far behind.
- **Leave security updates off, and rely on the two audits.** Rejected. The audits say a package is
  vulnerable; someone still has to notice and write the bump, and for a moderate or low advisory no
  run turns red.

## Consequences

- The first fix, #325, was opened about a minute after the setting went on, for a moderate advisory
  in a development package that had been left for the next routine update.
- A fix pull request can arrive at any time and against `dev`. It runs the same checks as any other,
  and the owner merges it.
- Dependabot opens nothing when no fixed version satisfies the packages that depend on it. The alert
  stays open, and ADR-0067's `state:upstream` issue is still how that is tracked.
- An alert keeps its creation date, so it also shows when an advisory was first known. ADR-0067
  counts from the first audit report on `dev`, and that does not change.
- Packages without an advisory can fall behind, since nothing proposes their updates.
- A fork does not copy the setting. The commands are in `docs/reference/ci-pipeline/workflows.md`
  § Repository security settings.

## References

- Issue #260; `docs/internal/audits/security/audit-2026-11-28/findings-log.md`, S-11
- `.github/dependabot.yml`; pull request #325
