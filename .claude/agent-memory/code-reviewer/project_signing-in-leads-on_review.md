---
name: signing-in-leads-on-review
description: Approve w/ warnings on fix/427-sign-in-leads-on; heuristic on browser tests that a new page load makes pass by itself
metadata:
  type: project
---

Verdict: approve with warnings, branch fix/427-sign-in-leads-on (#427, #410, ADR-0089).

**How to apply:** When a change turns a move inside the app into a full page load, or takes an entry out of the history, re-read every browser test that then goes Back or expects something to be gone. A full load ends the script that waits for an answer and empties what was in memory, so "nothing moves" and "it is gone" can pass without the code they were written for. Delete or change such a test. Read the comments that say what Back leads to as well.
