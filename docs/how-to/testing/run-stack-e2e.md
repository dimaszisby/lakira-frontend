# Run the stack E2E specs

`cypress/e2e/stack/` holds the specs that need the real backend: the signed-in pages checked for
accessibility in both themes, the invite-and-switch journey, the invites that wait and cancelling one, the
password reset, signing out, the metrics list, a category's metric list and the categories list at four widths in both list modes, and the journey from a new metric to its dashboard card
and a logged value, through deleting that value and taking the metric off the dashboard and
back, with a metric's own pages checked for accessibility, and what each page says when its data
cannot be loaded. CI runs them every night, and no pull request waits for them, so run them on your
machine when a change touches a signed-in page, the app layout, or an auth or token flow, and before
a release (`.claude/rules/workflow.md`, gate table). To run them in CI instead, see [Run them in CI](#run-them-in-ci).

## 1. Start the backend and Mailpit

From this repository, with `lakira-backend` checked out beside it:

```bash
docker compose -f ../lakira-backend/docker-compose.yml up -d
```

That starts the API on `:8001`, its database, Redis, RabbitMQ and Mailpit on `:8025`. The Compose
`app` service always sends mail to Mailpit, whatever the backend's `.env` says (lakira-backend
`docs/how-to/development/read-outbound-email.md`).

The image has to have every commit on backend `dev`, or the stack specs refuse to run. Their
preflight names the commits the image lacks. Rebuild it from an up-to-date `dev` checkout, passing
the commit, so the image reports it on `/health`:

```bash
APP_RELEASE=$(git -C ../lakira-backend rev-parse HEAD) docker compose -f ../lakira-backend/docker-compose.yml up -d --build mailpit app
```

With the commit, the check asks GitHub which `dev` commits it lacks. Without it the image reports
`release: "unknown"`, and the check falls back to comparing the image's creation time with the
commits on `dev`, which an image built from another branch after the newest `dev` commit also
passes; the output says which it used. To run against an older image on purpose, set `E2E_ALLOW_STALE_BACKEND=1`; the output says
so. If Docker or GitHub cannot be reached, the check reports that it did not run and the specs go
on. The container is `node_app` unless `E2E_BACKEND_CONTAINER` names another.

## 2. Start the app

Either the dev server:

```bash
npm run dev
```

or what CI runs, which is closer to production:

```bash
npm run build && npm run start
```

A dev server that has been running since before a dependency change still serves the old code
from memory. Restart it after `npm install`.

## 3. Run the specs

```bash
npm run test:e2e:stack
```

The specs check the stack first and stop with one message naming anything that is not running, and
how to start it. They create fresh users each run (`e2e-<role>-<number>@example.com`) and read every
token from Mailpit; nothing needs to be seeded, and nothing is stored.

## Run them in CI

The `frontend-stack-e2e` workflow (`.github/workflows/stack-e2e.yml`) runs both stack suites every
night at 04:00 UTC against a backend built from lakira-backend `dev`. To run it now:

```bash
gh workflow run frontend-stack-e2e
```

Add `--ref <branch>` to test a branch other than `dev`. The run's summary names the backend commit
it tested, and a failed run uploads `stack-cypress-videos` and `stack-cypress-screenshots`. A pull
request runs it only when it changes the workflow file itself or the backend start it shares
(`.github/actions/start-lakira-backend/`).

There the preflight does not ask GitHub what `dev` holds, because `dev` can move while the run
builds. The start step sets `E2E_EXPECTED_BACKEND_COMMIT` to the commit it built, and the specs run
only if `/health` reports that commit. Leave it unset on your own machine; while it is set,
`E2E_ALLOW_STALE_BACKEND` has no effect.

## Point it elsewhere

| Variable           | Default                        |
| ------------------ | ------------------------------ |
| `CYPRESS_BASE_URL` | `http://127.0.0.1:3000`        |
| `E2E_BACKEND_URL`  | `http://localhost:8001/api/v1` |
| `E2E_MAILPIT_URL`  | `http://localhost:8025`        |

All three must be local hosts. The specs create accounts, so they refuse any other address before
sending a request.

## When it fails

- **"The local stack is not fully running"**: start what it names.
- **"The backend reports release … not the commit this run expects"**: something other than the
  image the run built answers on `:8001`. On your own machine, unset `E2E_EXPECTED_BACKEND_COMMIT`.
- **"No verify email to … arrived in Mailpit"**, or **"Found the … email … but no link"**: the
  backend changed an email's subject or link. Update the patterns in
  `cypress/support/mailpit.ts`; nothing else knows about them.
- **An accessibility violation** prints the rule, the element and axe's reason, colours and ratio
  included. Fix it, or, if it is genuinely exempt, add an exclusion to
  `cypress/support/a11y.ts` that cites the ADR or WCAG criterion.
- **429 responses**: the backend rate-limits registration and sign-in. Its `.env.example` ships
  `DISABLE_RATE_LIMITING=false` and allows `true` "only for local testing / fuzzing"; the specs were
  written against a local backend with it set to `true`. With limits on, repeated runs may be
  throttled. Registration is the tightest: 10 per hour per IP (`RATE_LIMIT_REGISTER_IP_MAX`,
  since backend #127), and every run registers fresh users, so a second run within the hour can
  fail with "Too many registration attempts". `DISABLE_RATE_LIMITING=true` switches it off too.
