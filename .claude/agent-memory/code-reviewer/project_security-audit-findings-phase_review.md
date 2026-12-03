---
name: security-audit-findings-phase-review
description: Reviewing the findings phase of a public audit that links public rows to withheld findings; what the linkage itself discloses
metadata:
  type: project
---

Request changes; phase 5 (findings) of the 2026-11-28 security audit, branch docs/217-security-audit-2026-11-28.

**How to apply:** Giving a withheld finding an id and annotating public rows with it turns every
earlier static observation on those rows into a confirmed result, so audit the rows the id now points
at, not just the new files: STRIDE rows in the threat model, matrix evidence cells that cite the
defect's exact `file:line`, "probed, result withheld" rows whose neighbour states the missing check,
and contrast clauses ("X is capped" beside a Not met for Y). Also read what a CWE or a placeholder's
acceptance criteria narrows (a CWE title can name the mechanism; "each page it touches" names the
shape of the fix; sizes differ by breadth). Then check the private drafts as a reviewer of the code,
not of the prose: for every "the attacker cannot X because Y is absent", read what the code does
when Y is absent (absence often takes a failure path that still acts), and for every "the check
stops unauthenticated callers" read whether it tests presence or validity. Recount "carried by
exactly one" claims across the appendix rows by script, since appendices share ids with several
findings. Acceptance criteria that only a later event can meet (publish after merge, confirmed by the
next audit) contradict `.claude/rules/documentation.md`. Run typecheck and lint, but expect failures
from untouched `src/` on a docs-only branch cut from an older `dev`; say so rather than blame the diff.
