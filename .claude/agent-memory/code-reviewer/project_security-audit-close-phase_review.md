---
name: security-audit-close-phase-review
description: Reviewing the close phase of a dated audit (pointers, how-to rewrite, gates table); where a procedure doc drifts from the decisions it cites
metadata:
  type: project
---

Approve with warnings; phase 6 (close) of the 2026-11-28 security audit, branch docs/217-security-audit-2026-11-28.

**How to apply:** A how-to rewritten from a run's decisions restates those decisions in one line, and
the one-line form loses the qualifier (a "High or Medium" rule became "all security findings"). Read
each restated rule against the decision entry it cites, word by word. For a gates table, compare it
with the repo's gate list in `.claude/rules/workflow.md` and with the CI job's step list, not with the
run's own plan: a plan that lists the gates before the run silently drops the ones it never meant to
run, and the table then omits them instead of reporting them skipped. Open the cited `file:line`
values in the audited commit with `git show <sha>:<path> | grep -n`, since an off-by-one line
number in a pointer row is cheap to check and easy to get wrong. For disclosure, a procedure doc
that uses generic placeholders is safe; the risk in a close phase is the README summary row and the
how-to's examples, so grep them for the withheld classes by name. Typecheck and lint fail on
untouched `src/` on a branch cut before a dependency fix landed; run them, report the output, and
say it is not the diff.
