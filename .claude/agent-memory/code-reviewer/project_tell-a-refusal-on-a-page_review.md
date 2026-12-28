---
name: tell-a-refusal-on-a-page-review
description: Approve w/ warnings on fix/423-tell-a-refusal-on-a-page; heuristics on "still mounted" standing for "still visible", and on clean-up tied to a later event
metadata:
  type: project
---

Verdict: approve with warnings, branch fix/423-tell-a-refusal-on-a-page (#423, ADR-0088).

**How to apply:** When a fallback message is skipped because the form "is still there and shows the error itself", check that the inline error is visible in every state the user can reach while the request is pending: a closed popover, changed input, or a collapsed section keeps the component mounted and hides the text. When data is cleared to protect the next user of a browser at a later event (sign-in), ask what that person can see before the event happens, and read the ADR's reason against it.
