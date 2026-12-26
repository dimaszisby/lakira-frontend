# Daily pipeline playbook

What runs, when, and what to do when a job goes red.

## The workflows

Which jobs run, in what order and on what: [`ci-pipeline/workflows.md`](../../reference/ci-pipeline/workflows.md).
The short version: every job of `frontend-ci` starts at once and "CI passed" needs all of them, while
`frontend-performance`, `dependency-audit` and `frontend-stack-e2e` run nightly.

## Reproduce a failure locally

Match the job before debugging anything:

```bash
# checks
npm run lint && npm run lint:css && npm run typecheck && npm run format

# unit / integration
npm run test:unit
npm run test:integration

# api-contract
npm run api:spec:check && npm run api:types:check

# e2e — needs the app running
npm run build && npm run start &
npm run test:e2e
```

`/pre-push` runs the whole sequence.

## Common failures

| Job                            | Symptom                         | Fix                                                                                                                                                                                                                                                                                               |
| ------------------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-contract`                 | "generated API types are stale" | `npm run api:types:generate`, commit the result.                                                                                                                                                                                                                                                  |
| `api-contract`                 | "snapshot has drifted"          | `npm run api:spec:sync`, then regenerate types. Commit both.                                                                                                                                                                                                                                      |
| `api-contract`                 | "could not fetch"               | GitHub did not send the backend's spec after four tries, so nothing was compared. Rerun the job in a few minutes. A 404 is not tried again: check the address it prints.                                                                                                                          |
| `checks`                       | Passes locally, fails in CI     | Node version. CI runs the major in `.nvmrc` (24); run `nvm use`.                                                                                                                                                                                                                                  |
| `e2e`                          | Times out on first visit        | The app did not start. Check the job's "Build app" step passed and `npm run start` bound to `127.0.0.1:3000`.                                                                                                                                                                                     |
| `security`                     | `npm audit` high finding        | A production dependency is affected, so every PR fails until it is fixed. Merge Dependabot's PR if there is one, or upgrade it (`npm audit fix`, no `--force`, then the full gates). If it cannot be upgraded, record the exception rather than lowering the threshold.                           |
| `dependency-audit` (nightly)   | `npm audit` high finding        | A development dependency is affected; PRs stay green. Fix it as its own task, the same way, from Dependabot's PR if there is one. The failure email goes to whoever last edited the workflow's cron line.                                                                                         |
| `frontend-stack-e2e` (nightly) | A stack spec fails              | First read the run summary for the backend commit it tested: a change on backend `dev` since the last green run is the likeliest cause. Then reproduce with that backend locally ([run-stack-e2e.md](../testing/run-stack-e2e.md)). If the stack did not start, the job prints the backend's log. |
| `secret-scan`                  | gitleaks hit                    | Rotate the credential first, then remove it from history. A revert does not un-leak it.                                                                                                                                                                                                           |
| none: `git push` itself        | "Push cannot contain secrets"   | Push protection found a secret in a commit, which has not left your machine. Take it out of that commit and push again. Never use the bypass link GitHub offers.                                                                                                                                  |
| `ci` (CI passed)               | Red while the other jobs ran    | Not a failure of its own: its log lists each job's result. Open the job that is not `success`. A `cancelled` one means a newer push replaced the run. A build failure shows as `e2e` failing at its "Build app" step (ADR-0038).                                                                  |

## Notes

- **Lint warnings fail CI.** `npm run lint` runs with `--max-warnings=0`, so a `checks` or
  `security` failure reading "ESLint found too many warnings" is a real lint failure: fix the
  warning. See `.claude/rules/code-style.md`.
- **Coverage gates the `unit` job twice.** `test:unit:ci` enforces the global thresholds in
  `jest.config.ts`, and `coverage:check` runs with `--strict` against the per-folder goals in
  `coverage-goals.json`. Never lower either to make a build pass.
- CI uses no secrets. Coverage goes up as a workflow artifact, not to Codecov.

## Related

- [`../../reference/commands.md`](../../reference/commands.md)
- [`../../reference/ci-pipeline/`](../../reference/ci-pipeline/)
- [`../../internal/initiatives/cicd/`](../../internal/initiatives/cicd/)
