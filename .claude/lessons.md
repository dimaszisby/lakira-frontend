# Claude Lessons — Lakira Frontend

Persistent record of corrections and patterns learned on this project.
What belongs here: `.claude/rules/workflow.md` § Self-improvement loop.

<!-- Entries added below as lessons are learned. Format:
## [YYYY-MM-DD] <short title>
**Mistake**: what went wrong
**Rule**: the pattern to follow instead
**Why**: reason / context
-->

All fifteen lessons logged from 2026-08-17 to 2026-10-21 were promoted into `.claude/rules/` on
2026-10-23 and removed here (kit `docs-diet`; its checklist says where each one went). Older
documents cite them by date; the full entries are in `git show 9c081c3:.claude/lessons.md`.

## [2026-12-16] A `\u` escape in a PR body arrives changed

**Mistake**: The body of PR #297, posted with `gh pr create --body-file`, quoted the contract's
patterns as written in the source, such as `^[^\u0000]*$`. The file was plain ASCII, checked with
`od`, but the body GitHub stored read `\^@` in place of `\u0000` and `\^_` in place of `\u001F`.
`\u007F` arrived intact. Nothing failed, and it showed only when the stored body was compared with
the file.

**Rule**: In a PR body, issue or comment, name a control character in words or as a code point
(`U+0000 to U+001F`), never as a `\u` escape; point to the source file for the exact pattern.
After `gh pr create` or `gh pr edit`, compare what GitHub stored with the file:
`diff <(gh pr view <n> --json body --jq .body) .git/PR_BODY-<branch>`.

**Why**: Where the text changes, `gh` or GitHub, is not known, and it changes silently. The same
hazard in source files is in `.claude/rules/code-style.md`, Editing hazards; this is its
counterpart for text that leaves the repository.
