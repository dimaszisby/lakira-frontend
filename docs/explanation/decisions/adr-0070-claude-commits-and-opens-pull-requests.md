# ADR-0070 — Claude commits and opens pull requests; each kind of bug has its own flow

- **Status:** Accepted
- **Date:** 2026-12-23
- **Related:** amends [ADR-0044](./adr-0044-every-task-starts-from-an-issue.md), decision 2; relies on
  [ADR-0039](./adr-0039-dev-is-protected-by-a-ruleset.md) and
  [ADR-0041](./adr-0041-main-is-reset-onto-dev-and-protected-by-a-release-gate.md)
- **Origin:** issue #318; lakira-backend made the same decision in its ADR-0126

---

## Context

Claude Code did the work here, and the owner ran every `git commit`, `git push` and `gh pr create`
by hand from prepared files. `.claude/settings.json` and `.claude/hooks/validate-bash.sh` refused
those commands to Claude. The rule dates from before `dev` and `main` had rulesets, when nothing
else stopped an unreviewed change. Both now refuse a direct push and a force push, and merge only a
pull request with "CI passed" green.

The rulesets ask for no approval, since the owner cannot approve a pull request opened from their own
account. So GitHub does not stop Claude from merging, and the local guard had gaps: it let through an
approval, a merge through `gh api`, and any command written as `git -C <dir>` or `gh pr -R <repo>`.

Plan mode was required from "3+ steps", which left out a short change that matters. No rule covered
red CI on an open branch, production being down, or a security hole.

## Decision

The owner chose, on 2026-12-23:

1. **Claude commits, pushes a feature branch and opens its pull request into `dev`,** once the owner
   has approved the plan and the gates pass, without asking again.
2. **The owner chooses the work, approves plans, merges, and promotes `dev` to `main`.** Claude never
   merges, approves or closes a pull request, rebases, force-pushes, or pushes to `dev` or `main`.
   The deny list and the hook keep refusing those, and the gaps above are closed.
3. **No Claude attribution** in a commit, a pull request or an issue. The hook refuses text that has
   it.
4. **Plan mode for every task,** except a trivial edit, failing CI on an open branch, and a normal
   bug.
5. **A bug follows one of four flows:**
   - **A normal bug:** Claude files a short issue without asking, says the cause and the intended
     fix, writes a failing test, fixes it and opens the pull request. A fix that changes an
     interface, a data contract, a dependency, or an auth or routing boundary needs a plan first.
   - **Failing CI on an open branch:** fixed on that branch, with no new issue.
   - **Production down:** Claude gives the owner the one smallest change that restores service, and
     it goes out once they agree. The issue, the full review and the incident record follow.
   - **A security hole:** a private advisory, never an issue, because this repository is public.
6. **Any other new finding is still confirmed with the owner** before it becomes an issue, as
   ADR-0044 says.

The rules are in `.claude/rules/workflow.md`, § Plan mode default, § Commit and PR ownership and
§ Bugs.

## Options considered

- **Ask before each commit or pull request:** rejected. The plan is already approved, and the owner
  still reviews the result before merging.
- **Remove the whole block, and rely on the written rule:** rejected. The backend has no block, but
  this repository already had one, and merging is the step nothing else guards.
- **Claude merges once the checks pass:** rejected. Nobody but Claude would have read the change.
- **Plan mode only for a change that is hard to undo:** rejected. The owner wants the thinking to
  come before any change that affects the code.
- **A plan before every bug fix:** rejected. The stated cause and a failing test already say what the
  fix must do.

## Consequences

- A pull request can appear without the owner running a command, and for a normal bug before they
  have seen the fix. Merging is where they check it.
- Its author is the owner's account, so it reads as the owner's own.
- The hook reads the text of a command, so it is a guard against mistakes and not a sandbox.
- A CI fix on an open branch and an outage fix are the two changes that do not start from an issue.
- A fork copies this permission but not the rulesets. Until it applies them
  (`docs/reference/ci-pipeline/workflows.md` § Branch rules), the hook alone guards its `dev` and
  `main`.
