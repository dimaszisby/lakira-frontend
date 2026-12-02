# CLAUDE.md

Guidance for Claude Code (claude.ai/code) working in this repository.

This file is an **index**. The substance lives one hop away in `.claude/rules/`, each scoped by `paths:` frontmatter so it loads only when relevant. Do not restate rule content here.

## Project overview

Lakira frontend — Next.js 16 (App Router) + React 19 + TypeScript. Server state via TanStack Query, client state via Jotai, forms via React Hook Form + Zod, styling via Tailwind 3 over a CSS-variable token system, accessible primitives from Ariakit.

Pairs with `lakira-backend` (Express/TypeScript REST API). All backend calls route through `/api/proxy/[...path]`; the contract lives in `docs/reference/api/lakira-backend-openapi.json`.

Branches: `dev` (working) and `main`. No `staging`.

## Rules

| File                                                               | Covers                                                                         |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| [`workflow.md`](.claude/rules/workflow.md)                         | Plan mode, branching, commit/PR ownership, self-improvement loop, verification |
| [`commands.md`](.claude/rules/commands.md)                         | Pointer to the canonical command list                                          |
| [`documentation.md`](.claude/rules/documentation.md)               | Where docs go, kit sizing, ADR promotion                                       |
| [`architecture.md`](.claude/rules/architecture.md)                 | Layer boundaries, feature-module anatomy, App Router and `@modal` routing      |
| [`code-style.md`](.claude/rules/code-style.md)                     | Formatting, component and import conventions, active lint rules                |
| [`data-access.md`](.claude/rules/data-access.md)                   | The proxy hop, error normalization, TanStack Query keys and cache              |
| [`forms-and-validation.md`](.claude/rules/forms-and-validation.md) | Zod schema organisation, RHF wiring, what Zod is and is not for                |
| [`testing.md`](.claude/rules/testing.md)                           | Two Jest configs, RTL, MSW, `jest-axe`, Cypress                                |
| [`environment.md`](.claude/rules/environment.md)                   | The `NEXT_PUBLIC_*` exposure rule and the full env matrix                      |
| [`security.md`](.claude/rules/security.md)                         | Session cookie, proxy auth allowlist, CSP, injection, secrets                  |
| [`styling.md`](.claude/rules/styling.md)                           | The six-layer token system and its hard rules                                  |
| [`accessibility.md`](.claude/rules/accessibility.md)               | WCAG 2.1 AA baseline, Ariakit-first, `jest-axe`                                |
| [`performance.md`](.claude/rules/performance.md)                   | Budgets, what costs bundle size, rendering guidance                            |

Read [`.claude/lessons.md`](.claude/lessons.md) at session start.

## Commands

Canonical list: [`docs/reference/commands.md`](docs/reference/commands.md). Do not keep a second copy anywhere.

```bash
npm run lint && npm run lint:css && npm run typecheck && npm run test:unit
```

Those are CI's `checks` and `unit` jobs. Run them before proposing a change is complete; `/pre-push` runs the full sequence.

## Task defaults

**Commit and PR ownership:** Claude does not run `git commit`, `git push`, `git merge`, `git rebase`, or `gh pr create`. Those are the user's, manually. End every completed task with a ready-to-use PR message instead. Enforced in `.claude/settings.json` and `.claude/hooks/validate-bash.sh`.

**Branching:** always off `dev`, never `main`. `.claude/hooks/guard-branch.sh` blocks edits on `main`.

Plan mode for anything non-trivial — 3+ steps or an architectural decision.

**Task ids are issue numbers.** Every task starts from a GitHub issue: the branch is `<type>/<N>-<slug>`, commits carry `refs: #N`, and the PR says `Closes #N`. A kit is written only for work of two days or more (ADR-0044).

## Agents and skills

Agents: `code-reviewer`, `test-writer`, `doc-writer`, `ci-debugger`.
Skills: `/pre-push`, `/new-feature`, `/new-route`, `/sync-api-types`.

## Documentation map

[`docs/README.md`](docs/README.md) is the entry point. `docs/` is organised by reader purpose ([Diátaxis](https://diataxis.fr/)), matching `lakira-backend`. **Placement rules: `.claude/rules/documentation.md`** — consult it before creating any document.

|                     |                                                                                   |
| ------------------- | --------------------------------------------------------------------------------- |
| `docs/tutorials/`   | Learning — getting started, first feature slice, first component                  |
| `docs/how-to/`      | Task recipes — development, testing, releases, ci-cd, security                    |
| `docs/reference/`   | Lookup — commands, configuration, design tokens, routes, API contract, components |
| `docs/explanation/` | Understanding — architecture (C4 + Mermaid), **ADR registry**, testing strategy   |
| `docs/internal/`    | Working material — initiative kits, audit runs, incidents, todos, archive         |

Worth knowing about:

- [`docs/internal/incidents/`](docs/internal/incidents/) — four postmortems covering routing, caching, prefetch, and `searchParams`. Check these before touching those areas; the causes recur.
- [`docs/explanation/testing-strategy.md`](docs/explanation/testing-strategy.md) — the full pyramid.
- [`docs/reference/components/README.md`](docs/reference/components/README.md) — UI standards, read in the order that README gives.
- [`docs/internal/todos/`](docs/internal/todos/) — dated records of findings; open work is in [GitHub Issues](https://github.com/dimaszisby/lakira-frontend/issues) since 2026-10-25 (ADR-0044).
- [GitHub Issues](https://github.com/dimaszisby/lakira-frontend/issues) — every open item, ranked by labels. **"What's next" is answered from here** (`.claude/rules/workflow.md` § What's next). The debt register, [`register.md`](docs/internal/initiatives/frontend-debt-register/register.md), is frozen as a record since 2026-10-25 and maps each old `F-NN` to its issue.
- [`docs/explanation/decisions/`](docs/explanation/decisions/) — the ADR registry, one decision per file. Check **Status** before trusting one.
- [`docs/reference/commands.md`](docs/reference/commands.md) — canonical npm scripts. Do not keep a second copy elsewhere.

## Known state of the repo

Things a reasonable reader would otherwise assume are true, and are not:

- **Cache keys are organization-scoped.** Every `src/features/*/keys.ts` except `auth` takes `organizationId` as a required first argument, so a missed call site is a compile error. Do not add a key factory without it — see ADR-0015 and `src/features/__tests__/key-tenant-scoping.test.ts`.
- **No file is exempt from the layer rule.** `src/components/**` was unmapped in `boundaries/elements` until 2026-08-17, so the `components` boundary never ran and 18 inversions accumulated. Six files were then quarantined at the bottom of `eslint.config.mjs`. The last two, `Header.tsx` and `Sidebar.tsx`, were brought inside the rule on 2026-10-13 (kit `unquarantine-layout-files`): the sign-out mutation now lives in `src/app/(app)/_components/AppShell.tsx` and reaches the sidebar as props. Do not start a new exemption list.
- **Integration tests are MSW-backed, per test rather than globally.** `src/test-utils/msw/handlers.ts` is an empty array _by design_: the server runs `onUnhandledRequest: "error"` and each suite declares its own requests via `server.use()`. That is stricter than a shared handler list. (An earlier note here claimed tests mocked feature hooks at module level; verified false on 2026-08-27 — no suite does.)
- **Coverage thresholds are real as of 2026-08-27, and measure source only as of 2026-10-19.** Global thresholds sit just below measured coverage: 54/45/48/54 % against a measured 55.61/46.14/49.74/55.13 % on 2026-10-19. Before that date test files counted as source, so every integration suite lowered the figure; the old 42/43/37/41 % was on that basis. `coverage:check --strict` runs in CI. Before 2026-08-27 they were 3/2/3/3 %, roughly a tenth of actual. Do not lower them to make a build pass, and ratchet them again when measured coverage is two points clear.
- **The OpenAPI snapshot drifts whenever the backend publishes a spec change**, even a description-only one; last synced 2026-11-29 (backend #362 and #366). The `api-contract` check then fails on `dev` and on every open PR at once. Run `npm run api:spec:check` before trusting `src/types/dtos/**` and before handing over any PR — `api:types:check` compares only local files. It is a gate that works, not a known gap.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
