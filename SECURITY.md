# Security Policy

## Reporting a vulnerability

**Do not open a public issue for a security problem.**

Report privately through GitHub's
[private vulnerability reporting](https://github.com/dimaszisby/lakira-frontend/security/advisories/new)
on this repository. If that is unavailable, contact the maintainer directly through their
GitHub profile.

Please include:

- What the issue is and where (file path, route, or request that triggers it).
- What an attacker could achieve with it.
- Steps to reproduce, or a proof of concept.
- Any suggested fix, if you have one.

This project is maintained by a single developer. Acknowledgement is best-effort, typically
within a week. There is no bug-bounty programme.

## Scope

This repository is the **frontend** — a Next.js App Router application. The backend API it
pairs with lives at [`lakira-backend`](https://github.com/dimaszisby/lakira-backend) and has
its own policy; report server-side issues there.

In scope here:

- Session-cookie handling and the `/api/auth/*` routes.
- The backend proxy at `/api/proxy/[...path]`, including its authentication allowlist.
- Content Security Policy and the security headers in `next.config.ts`.
- Cross-site scripting, including anything reaching `dangerouslySetInnerHTML`.
- Client-side exposure of data that should be server-only.
- Dependency vulnerabilities reachable from application code.

Out of scope:

- Findings that require a compromised or physically present device.
- Missing headers or configuration with no demonstrated impact.
- Automated scanner output without a working proof of concept.
- Denial of service through volumetric traffic.
- Issues in the staging backend deployment rather than this codebase.

## Dependency advisories

Every advisory `npm audit` reports is fixed within a time set by its severity, counted from when
the audit first reports it on `dev`
([ADR-0067](docs/explanation/decisions/adr-0067-dependency-advisories-are-fixed-within-a-set-time-per-severity.md)):

| Severity | Production dependencies | Development dependencies                              |
| -------- | ----------------------- | ----------------------------------------------------- |
| Critical | 7 days                  | 30 days                                               |
| High     | 14 days                 | 30 days                                               |
| Moderate | 30 days                 | at the next routine dependency update, within 90 days |
| Low      | 90 days                 | at the next routine dependency update, within 90 days |

A high or critical advisory in a production dependency also fails every pull request
([ADR-0023](docs/explanation/decisions/adr-0023-pull-requests-block-on-production-advisories-only.md)).

When no fix can be taken without `npm audit fix --force`, an `overrides` entry or a major version
change, the advisory gets an issue labelled `state:upstream`, naming the advisory, the dependency
path, why the fix cannot be taken and a review date, counted from the day the issue is filed, no
later than the time above. The clock stops until a compatible fix ships. A high or critical one in a
production dependency still fails every pull request meanwhile; its issue records how merges
proceed, which is the maintainer's decision.

## Known gaps

This repo publishes its own readiness assessment rather than implying it has none. See
[`SAAS-BASE-CHECKLIST.md`](SAAS-BASE-CHECKLIST.md) and the dated audit under
`docs/internal/audits/saas-readiness/`.

Security-relevant items already known and tracked — please do not re-report these:

- Error monitoring is off unless the deployment sets `SENTRY_DSN`. It runs on the server only,
  and browser stack traces are not symbolicated (ADR-0024). CSP violation reports are written
  to the server's log stream at `warn`, which is not forwarded.
- The Content Security Policy still allows inline styles (`style-src 'unsafe-inline'`), by
  decision: what CSS may fetch is limited to known origins instead (ADR-0030). Script is allowed
  by per-request nonce only (ADR-0026).
- Log lines are scrubbed by pattern, which is a net and not a guarantee. The logger's entries and
  whatever the server prints with `console.error` are covered (ADR-0027, ADR-0029).
  `console.warn`, `console.log` and a dependency that writes to the output streams directly are
  not.
- The three unauthenticated telemetry endpoints are bounded per server process, not per client:
  each has a byte cap and a per-minute budget, and one caller can spend the budget for that
  minute. A per-client limit waits on a client address the app can trust.
- `TRACE` answers a bare 500 and `TRACK` a bare 400, without the security headers. Both are refused
  before any app code runs, no browser can send either, and neither reflects anything. The reverse
  proxy in front of the deployed app is to refuse both, a step of the deploy (#194).

A **fork** of this repository inherits all of the above. Read the checklist before deploying
one.

## Handling practices

- Secrets never enter the repository. `gitleaks` runs over full history in CI; a hit means the
  secret is already public and must be rotated, not merely deleted.
- `npm audit --omit=dev --audit-level=high` gates every pull request: a high-severity advisory in a
  production dependency fails the build. A nightly workflow audits every dependency, development
  tooling included. Dependabot opens a pull request when a vulnerable package has a fix
  ([ADR-0072](docs/explanation/decisions/adr-0072-dependabot-opens-npm-security-fixes-and-routine-bumps-stay-manual.md)).
- GitHub's secret scanning, push protection and code scanning are on. They are repository settings,
  which a fork does not copy: see `docs/reference/ci-pipeline/workflows.md`, "Repository security
  settings".
- Nothing sensitive goes behind a `NEXT_PUBLIC_` name — that prefix inlines the value into the
  client bundle at build time and publishes it permanently. See `.claude/rules/environment.md`.
