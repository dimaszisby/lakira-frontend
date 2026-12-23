---
name: pre-push
description: Run the full local validation checklist before pushing. Use before committing and opening a pull request, or when the user says "pre-push", "ready to push", "check before I push", or asks whether a branch is safe to open a PR from.
---

# Pre-Push Validation

Run the gates CI runs, locally, in this order. Stop at the first failure: a later gate run on a tree that already fails one tells you little. CI runs its jobs side by side since 2026-10-21 (ADR-0036), so a red run can name several at once.

## Sequence

```bash
npm run lint            # 1
npm run lint:css        # 2
npm run typecheck       # 3
npm run format          # 4
npm run test:unit       # 5
npm run test:integration # 6
npm run api:spec:check  # 7
npm run api:types:check # 8
npm run security:audit  # 9
npm run build           # 10
```

Notes on reading the output:

- **Gate 1** runs with `--max-warnings=0`, so any warning fails it, the same as an error. There is no pre-existing backlog to discount: `dev` has been at zero since 2026-09-24.
- **Gate 4** is `prettier --check`. It fails whole, not per-file, and `npm run format:fix` resolves it — never hand-format. It runs last of the four static gates in CI for the same reason it sits here: a formatting slip must not mask a type error.
- **Gates 7 and 8** failing means the backend shipped a contract change, not that this branch is broken. Report it as drift and point at `/sync-api-types`.
- **Gate 9** fails when an advisory is published, whatever this branch changed. `SECURITY.md` says how long one may stay.
- **Gates 7 and 9** depend on state outside this repo. If anything delays the pull request, run both again right before opening it.
- **Gate 10**: if gates 1–9 are green and the diff is test-only, say so and let the user decide whether to skip it.

E2E is deliberately not in this list — it needs a running app and takes minutes. Run it separately when the change touches a user journey:

```bash
npm run build && npm run start &
npm run test:e2e
npm run test:e2e:csp   # the same pages with the Content Security Policy enforced (ADR-0026)
```

If the change touches a signed-in page, the app layout, or an auth or token flow, also run the stack
suite against the local backend and Mailpit (`docs/how-to/testing/run-stack-e2e.md`), and report
it by name or as skipped:

```bash
npm run test:e2e:stack
```

## Report

```
Pre-push validation
  PASS lint
  PASS lint:css
  PASS typecheck
  PASS format
  PASS test:unit          (142 passed)
  FAIL test:integration   (1 failed — MetricsPageClient.int.test.tsx)

Result: BLOCKED at gate 6
```

Then the actual failure output, and a one-line diagnosis.

End with `Result: READY TO PUSH` or `Result: BLOCKED at gate <n>`. Never report READY without having run every gate.

## When green

If the owner has approved the work, commit, push and open the pull request as `.claude/rules/workflow.md` § Commit and PR ownership says, with the results above in its Verification table. If they asked only for the checks, report and stop.
