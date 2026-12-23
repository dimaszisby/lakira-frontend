# CI workflows

What each GitHub Actions workflow runs, in what order, and on what. Checked against
`.github/workflows/test.yml` and `.github/workflows/performance.yml` on 2026-09-26, and
`.github/workflows/dependency-audit.yml` on 2026-10-02, `.github/workflows/stack-e2e.yml` on
2026-10-21, and `.github/workflows/release.yml` on 2026-10-27. `performance.yml` and
`stack-e2e.yml` again on 2026-11-06, when they began sharing the backend start (#176).

This page is the one description of the pipeline. What to do when a job goes red is in the
[daily pipeline playbook](../../how-to/ci-cd/daily-pipeline-playbook.md); the npm scripts are in
[`commands.md`](../commands.md).

## Common to every job

| Setting         | Value                                                                                                                                                          |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runner          | `ubuntu-26.04`, pinned; not `ubuntu-latest`. Moving to the next Ubuntu is a deliberate PR, like a Node major.                                                  |
| Node            | `setup-node` with `node-version-file: .nvmrc` (24), `cache: npm`. See [ADR-0018](../../explanation/decisions/adr-0018-node-24-runtime-pinned-in-nvmrc.md).     |
| Install         | `npm ci` in every job; `node_modules` is never shared between jobs                                                                                             |
| Install scripts | Per `allowScripts`; any unlisted one still runs, with a notice. See [ADR-0019](../../explanation/decisions/adr-0019-dependency-install-scripts-are-opt-in.md). |
| Actions         | `actions/*` only, each pinned to a full commit SHA with the version as a comment; Dependabot bumps them weekly (`.github/dependabot.yml`)                      |
| Base image      | Pinned by version and digest; Dependabot bumps it weekly. See [updating the base image](../production-image.md#updating-the-base-image)                        |
| Secrets         | None. No job reads a repository secret, and coverage is not sent to any external service.                                                                      |

The pinning and install-script rules are in `.claude/rules/security.md`.

## `frontend-ci` (`test.yml`)

**Triggers:** `push` and `pull_request` to `main` and `dev`.
**Concurrency:** group `frontend-ci-<ref>`, `cancel-in-progress: true`. A new push to a ref cancels
the run still going on it.

```
checks ──────┐
unit ────────┤
fork ────────┤
integration ─┤
e2e ─────────┼─→ ci ("CI passed")
api-contract ┤
security ────┤
secret-scan ┤
image ───────┘
```

Every job starts at once. `ci`, named "CI passed", needs all nine, runs `if: always()`, and
fails unless each one succeeded: a failed, skipped or cancelled job fails it, and its log lists
every job's result. It is the one check the `dev` and `main` rulesets require (see Branch rules below).
Until 2026-10-21 the jobs from `checks` to `e2e` were a `needs` chain, about 12 to 14 minutes for
2 to 3 minutes of work; the first runs after it took 5m37s on a pull request and 5m16s on `dev`
([ADR-0036](../../explanation/decisions/adr-0036-ci-runs-its-jobs-in-parallel-behind-a-gate.md)).
A separate `build` job, which `e2e` waited on for its `.next` artifact, was folded into `e2e` on
2026-10-22, so the critical path pays one `npm ci` instead of two; the first runs after it took
3m01s on a pull request and 3m05s on `dev`
([ADR-0038](../../explanation/decisions/adr-0038-e2e-builds-the-app-itself.md)).

Only `e2e` downloads the Cypress binary, during its `npm ci`; there is no cache for it, because
one hit and saved nothing (ADR-0038). Every other job sets `CYPRESS_INSTALL_BINARY=0`, so
`npm ci` skips the download; typecheck needs only the package's bundled types.

| Job            | Name               | Timeout | Runs, in order                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Uploads                                          |
| -------------- | ------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `checks`       | Static checks      | 15 min  | `lint`, `lint:css`, `typecheck`, `format`                                                                                                                                                                                                                                                                                                                                                                                                                                         | none                                             |
| `unit`         | Unit tests         | 20 min  | `test:unit:ci` (global coverage thresholds), `coverage:check` (per-folder goals, `--strict`)                                                                                                                                                                                                                                                                                                                                                                                      | `coverage-report` (always)                       |
| `fork`         | Fork bootstrap     | 20 min  | `scripts/bootstrap-fork.sh --name acme-app` before `npm ci`, then `npm ci`, `format:fix`, and the script's printed step 3: `lint`, `typecheck`, `format`, `test:unit`, `build` (ADR-0052)                                                                                                                                                                                                                                                                                         | none                                             |
| `integration`  | Integration tests  | 20 min  | `test:integration`                                                                                                                                                                                                                                                                                                                                                                                                                                                                | none                                             |
| `e2e`          | E2E tests          | 30 min  | `build`, `npm run start` on `127.0.0.1:3000`, waits up to 120 s for it, `test:e2e:public`, `test:e2e:a11y` (the accessibility step), `test:e2e:csp`, stops the app                                                                                                                                                                                                                                                                                                                | `cypress-videos`, `cypress-screenshots` (always) |
| `api-contract` | API Contract Drift | 10 min  | `api:spec:check`, `api:types:check`                                                                                                                                                                                                                                                                                                                                                                                                                                               | none                                             |
| `security`     | Security Scan      | 20 min  | `security:scan`: `lint`, `lint:css`, then `npm audit --omit=dev --audit-level=high` (production dependencies only)                                                                                                                                                                                                                                                                                                                                                                | none                                             |
| `secret-scan`  | Secret Scan        | 10 min  | full-history checkout, gitleaks `8.30.1` binary verified against a hard-coded SHA-256, `gitleaks git . --redact`                                                                                                                                                                                                                                                                                                                                                                  | none                                             |
| `image`        | Production image   | 20 min  | `docker:smoke` (`scripts/image-smoke.sh`): builds `Dockerfile` with local build arguments, then checks non-root, no devDependencies, Node against `.nvmrc`, `/` and `/login` with a nonce, a static asset, the health check and `SIGTERM` (ADR-0048), no Node package manager and files the server cannot write (ADR-0060). Then Trivy `0.76.2` by digest on a `docker save` archive: a CycloneDX SBOM, and a gate on fixable high or critical advisories (ADR-0061). No `npm ci` | `image-sbom`                                     |
| `ci`           | CI passed          | 5 min   | `needs` all nine jobs, `if: always()`; prints each result, fails unless all are `success`                                                                                                                                                                                                                                                                                                                                                                                         | none                                             |

Details that decide whether a job fails:

- `format` is deliberately last in `checks`: a formatting failure is auto-fixable, so it must not
  hide a lint or type error in the same run.
- `lint` runs with `--max-warnings=0`, so a warning fails `checks` and `security` alike.
- `fork` fails when a gate depends on something the fork script removes or renames, such as a
  test reading `docs/internal/` (#219). Its steps follow the steps the script prints; change both
  together ([ADR-0052](../../explanation/decisions/adr-0052-a-bootstrapped-fork-is-checked-on-every-pull-request.md)).
- `e2e` runs `cypress/e2e/public/` in two steps. "Run E2E tests" takes the home spec and the
  `/login` keyboard check. "Run accessibility checks on the public pages" takes axe over every
  public page in both themes, contrast included, so an accessibility failure is named as one; it
  prints the rule, the element and axe's reason in the job log. Then `cypress/e2e/csp/` runs with
  the Content Security Policy enforced. The job has no backend, so `cypress/e2e/stack/` and
  `cypress/e2e/csp-stack/` do not run here; they run nightly in `frontend-stack-e2e`, below.
- `checks` covers the Cypress specs anyway: `typecheck` includes `cypress/tsconfig.json`, and
  `lint` covers `cypress/`.
- `e2e` sets `CYPRESS_BASE_URL=http://127.0.0.1:3000`. `cypress-screenshots` warns "No files were
  found" on every passing run; Cypress writes screenshots only when a test fails.
- The workflow grants `contents: read` to every job (S-09 of the 2026-11-28 audit); `secret-scan` and `image` also say so in their
  own `permissions` block. Neither installs Node on the runner; `image` builds inside Docker.
- No checkout keeps its credentials (`persist-credentials: false`), here or in any other workflow,
  so no later step can use the token through git (S-10).

## `frontend-performance` (`performance.yml`)

**Triggers:** `schedule` at `0 2 * * *` (02:00 UTC daily), `workflow_dispatch`, and a
`pull_request` to `dev` that changes `.github/workflows/performance.yml`, the backend start
(`.github/actions/start-lakira-backend/`) or `scripts/perf/`. Scheduled runs use the default
branch, `dev`; a dispatch can name another ref (`gh workflow run frontend-performance --ref <branch>`).
**Concurrency:** group `frontend-performance-<ref>`, `cancel-in-progress: true`.
**Permissions:** `contents: read`.
**Not a PR gate.** No other pull request runs it, so a change on backend `dev` cannot block one.

One job, `performance` (Lighthouse and Bundle Metrics), 45 min timeout. It checks out this
repository and lakira-backend `dev` side by side, as `frontend-stack-e2e` does, then:

1. starts the backend with the shared action, the same steps 1 to 5 as `frontend-stack-e2e` below;
2. `npm run build`, with the same `API_URL`, `NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_APP_URL`;
3. `perf:bundle-size`
4. `npm run start` on `127.0.0.1:3000`, wait up to 120 s
5. `perf:lighthouse`: the public routes, then the signed-in ones. It registers a user for the run
   and seeds its data through `/api/proxy`, then signs in afresh before every run of a signed-in
   route and passes the session cookie to Lighthouse. Each route gets three simulated runs for the
   category scores and one with real throttling for the Web Vitals
   ([ADR-0046](../../explanation/decisions/adr-0046-signed-in-routes-are-measured-against-a-backend-built-in-the-job.md));
6. `perf:web-vitals`, from the real-throttling runs
7. stops the app, prints the backend's log on failure, uploads `performance-reports`
   (`lakira-frontend/reports/performance`, always), and takes the stack down.

Thresholds, the public and signed-in routes, the Lighthouse version and runs per route all live in
`scripts/perf/performance-thresholds.json`. How the Lighthouse gate reads a result (median of the
runs, a redirect fails the route, pinned Lighthouse) is in `.claude/rules/performance.md`. Like
`frontend-stack-e2e`, it reads no secret.

## `dependency-audit` (`dependency-audit.yml`)

**Triggers:** `schedule` at `0 3 * * *` (03:00 UTC daily) and `workflow_dispatch`
(`gh workflow run dependency-audit`). Scheduled runs use the default branch, `dev`.
**Concurrency:** group `dependency-audit-<ref>`, `cancel-in-progress: false`, so a dispatched run
cannot cancel the nightly one.
**Permissions:** `contents: read`.
**Not a PR gate.** It runs on no push and no pull request.

One job, `audit` (Full dependency audit), 10 min timeout: checkout, setup-node from `.nvmrc`, then
`security:audit:full`. There is no `npm ci`: `npm audit` reads `package-lock.json`, so no package
code runs. Pull requests audit production dependencies only; this is where an advisory in
development tooling surfaces ([ADR-0023](../../explanation/decisions/adr-0023-pull-requests-block-on-production-advisories-only.md)).
A failed scheduled run is sent to whoever last edited the cron line, and GitHub disables the
schedule after 60 days without repository activity.

## `frontend-stack-e2e` (`stack-e2e.yml`)

**Triggers:** `schedule` at `0 4 * * *` (04:00 UTC daily), `workflow_dispatch`
(`gh workflow run frontend-stack-e2e`), and a `pull_request` to `dev` that changes
`.github/workflows/stack-e2e.yml` itself or the backend start it shares
(`.github/actions/start-lakira-backend/`). That last trigger exists because a workflow can be
neither dispatched nor scheduled before it is on the default branch.
**Concurrency:** group `frontend-stack-e2e-<ref>`, `cancel-in-progress: false`.
**Permissions:** `contents: read`.
**Not a PR gate.** No other pull request runs it (kit `stack-suites-in-ci`, D-01).

One job, `stack-e2e` (Stack E2E, signed in, real backend), 45 min timeout. It checks out this
repository to `lakira-frontend/` and lakira-backend `dev` to `lakira-backend/`, side by side, then
runs steps 1 to 5 through the composite action `.github/actions/start-lakira-backend`, which
`frontend-performance` uses too:

1. writes the backend's `.env` from its `.env.example`, with `JWT_SECRET` generated for the run and
   `DISABLE_RATE_LIMITING=true`;
2. `docker compose up -d --wait db redis rabbitmq mailpit` from the backend's own Compose file;
3. in the backend: `npm ci`, `migrate:development`;
4. builds and starts the backend's `app` service with `APP_RELEASE` set to its commit, and waits
   up to 180 s for `/api/v1/health`. It also sets `E2E_EXPECTED_BACKEND_COMMIT` to that commit for
   the later steps, so the specs check they run against this build, whatever merges into backend
   `dev` meanwhile (#319);
5. writes the backend commit, `/health`'s `release` and the frontend commit to the run summary;
6. in this repository: `npm ci`, `build` and `start` with `API_URL` and `NEXT_PUBLIC_API_BASE_URL`
   set to `http://localhost:8001/api/v1` and `NEXT_PUBLIC_APP_URL` to `http://127.0.0.1:3000`,
   waiting up to 120 s for the app. Before #199, `NEXT_PUBLIC_APP_URL` was what sent the
   server's own requests to `/api/proxy` back to this app; they now go to it on loopback
   (ADR-0050), and the value is the public origin `robots.ts` and `sitemap.ts` print;
7. `test:e2e:stack`, then `test:e2e:csp:stack`, each its own step; the second runs even when the
   first fails, with `--config trashAssetsBeforeRuns=false` so it keeps the first's videos and
   screenshots;
8. stops the app, prints the backend's log on failure, uploads `stack-cypress-videos` and
   `stack-cypress-screenshots` (always), and takes the stack down.

It reads no secret: lakira-backend is public, and every user the specs need is created during the
run. The stack helpers still refuse any non-local URL (`cypress/support/stack.ts`).

## `release` (`release.yml`)

**Triggers:** `push` to `main`, which is always a promotion
([ADR-0045](../../explanation/decisions/adr-0045-releases-are-versioned-on-dev-and-tagged-on-main.md)).
**Concurrency:** group `release`, `cancel-in-progress: false`, so a second promotion cannot cancel
the first one's tag.
**Permissions:** `contents: read` for the workflow; `contents: write` for its one job, the only
job in the repository that can write. The repository's default workflow token is `read`
(`gh api repos/dimaszisby/lakira-frontend/actions/permissions/workflow`, checked 2026-10-27).
**Not a PR gate.** It runs on no pull request.

One job, `release` (Tag and release), 5 min timeout: checkout without persisted credentials,
setup-node from `.nvmrc`, then reads `package.json`'s version. If tag `v<version>` exists, it
prints a notice and stops: the promotion carried no new version. Otherwise it runs
`release:notes` for that version and `gh release create v<version> --target <pushed commit>`,
which makes the tag and the release together. There is no `npm ci`: the script imports only Node
built-ins, and `gh` ships on the runner, so no package or third-party action runs with the token.
The version is bumped on `dev` beforehand with `release:prepare`
([`promote-dev-to-main.md`](../../how-to/releases/promote-dev-to-main.md)).

## Branch rules

`dev` has one repository ruleset, "dev (integration gate)", id 25639339, active with no bypass
([ADR-0039](../../explanation/decisions/adr-0039-dev-is-protected-by-a-ruleset.md)). It blocks
deleting `dev` and force-pushing to it, requires a pull request to merge (no approval needed; merge,
squash and rebase allowed), and requires "CI passed" from GitHub Actions. The branch need not be up
to date first.

`main` has one repository ruleset, "main (release gate)", id 25702940, active with no bypass
([ADR-0041](../../explanation/decisions/adr-0041-main-is-reset-onto-dev-and-protected-by-a-release-gate.md)).
It has the same four rules as `dev`'s, except that a pull request merges only as a merge commit,
so a promotion keeps `dev`'s commits as they are. Promotion is in
[`promote-dev-to-main.md`](../../how-to/releases/promote-dev-to-main.md).

The rulesets as applied are `.github/rulesets/dev.json` and `.github/rulesets/main.json`. To
compare them with what GitHub enforces:

```bash
gh api repos/dimaszisby/lakira-frontend/rulesets/25639339
gh api repos/dimaszisby/lakira-frontend/rulesets/25702940
gh api repos/dimaszisby/lakira-frontend/rules/branches/dev
gh api repos/dimaszisby/lakira-frontend/rules/branches/main
```

To change one, edit its file and apply it in the same pull request, for example
`gh api --method PUT repos/dimaszisby/lakira-frontend/rulesets/25639339 --input .github/rulesets/dev.json`.
To roll one back, `gh api --method DELETE repos/dimaszisby/lakira-frontend/rulesets/<id>`, or
switch it off under Settings > Rules.

**In a fork.** Forking copies neither ruleset. Once the fork's `main` shares history with its
`dev`, apply both, replacing `<owner>/<repo>`:

```bash
gh api --method POST repos/<owner>/<repo>/rulesets --input .github/rulesets/dev.json
gh api --method POST repos/<owner>/<repo>/rulesets --input .github/rulesets/main.json
```

Each call prints the new ruleset's id. "CI passed" is matched with GitHub Actions' app id, 15368,
which is the same in every repository. Labels are not copied either: run
`npm run labels:sync -- --apply` once ([`issue-tracker.md`](../issue-tracker.md)).

## Repository security settings

These are settings of the repository on GitHub, not files, so nothing in a commit shows them. The
states below were read back on 2026-12-24 (#260).

| Setting                       | State         | What it does                                                                                |
| ----------------------------- | ------------- | ------------------------------------------------------------------------------------------- |
| Dependabot alerts             | on            | Reports a package with a known vulnerability                                                |
| Dependabot security updates   | on            | Opens the pull request that fixes it, without an `npm` entry in `dependabot.yml` (ADR-0072) |
| Secret scanning               | on            | Reports a recognised secret anywhere in the history                                         |
| Push protection               | on            | Refuses a push that contains a recognised secret                                            |
| Code scanning, default setup  | on            | CodeQL reads the TypeScript, JavaScript and workflow files                                  |
| Private vulnerability reports | on            | Lets a reporter reach the maintainer privately (`SECURITY.md`)                              |
| Validity checks               | not available | Would say whether a leaked secret still works                                               |

- **Validity checks need a repository owned by an organization on a paid plan.** This one belongs to
  a personal account. GitHub accepts the request and leaves the setting off.
- **Code scanning does not block a merge.** The rulesets require only "CI passed", and CodeQL is not
  one of its jobs. It has no workflow file; its runs appear in Actions as `CodeQL`.
- Findings are in the repository's Security tab.

To read the settings and the open findings:

```bash
gh api repos/dimaszisby/lakira-frontend --jq .security_and_analysis
gh api repos/dimaszisby/lakira-frontend/vulnerability-alerts -i | head -1    # 204 is on, 404 is off
gh api repos/dimaszisby/lakira-frontend/code-scanning/default-setup --jq .state
gh api 'repos/dimaszisby/lakira-frontend/dependabot/alerts?state=open' --jq length
gh api 'repos/dimaszisby/lakira-frontend/code-scanning/alerts?state=open' --jq length
gh api 'repos/dimaszisby/lakira-frontend/secret-scanning/alerts?state=open' --jq length
```

**In a fork.** Forking copies none of them. An admin of a public fork switches them on, replacing
`<owner>/<repo>`; the alerts come first, since security updates depend on them:

```bash
gh api -X PUT repos/<owner>/<repo>/vulnerability-alerts
gh api -X PUT repos/<owner>/<repo>/automated-security-fixes
gh api -X PATCH repos/<owner>/<repo> -F 'security_and_analysis[secret_scanning][status]=enabled'
gh api -X PATCH repos/<owner>/<repo> -F 'security_and_analysis[secret_scanning_push_protection][status]=enabled'
gh api -X PATCH repos/<owner>/<repo>/code-scanning/default-setup -f state=configured
```

Private vulnerability reporting has its own command, with the rest of a fork's tracker setup, in
[`issue-tracker.md`](../issue-tracker.md#in-a-fork). Read the settings back afterwards with the
commands above: a reply without an error does not prove that one is on.

## Changing a workflow

- Update this page in the same change.
- Renaming the `ci` job's name, "CI passed", blocks every merge into `dev` and `main` until both
  rulesets name the new one (Branch rules above).
- Pin any new action by commit SHA, never by tag, and any new job's runner to the same `ubuntu-26.04` as the others.
- A job that needs a secret is a change of stance, since no job has one today; say so in the PR.
