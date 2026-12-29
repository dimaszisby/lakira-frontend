---
name: members-and-owners-review
description: Request changes on feat/426-owners; heuristics on a mutation's error kept by a dialog that stays mounted, and on sentences read for the user's own row
metadata:
  type: project
---

Verdict: request changes, branch feat/426-owners (#426, ADR-0091).

**How to apply:** When a dialog component stays mounted and only its `open` or target changes, its mutation keeps the last `error`. List every way it closes, the ones the parent does after an answer included, and check that each resets the mutation; then open it for another target, because a filter such as "not when it is the user's own" can let the old error through there. For a row that a refetch can take away behind an open dialog, close the dialog with Cancel and see where the focus is. When one sentence serves both the user's own row and someone else's, read it for each. For a cache change followed by a refetch, delete the change and then the refetch: a test whose fake backend answers at once sees no difference.
