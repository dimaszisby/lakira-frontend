---
name: leave-organization-review
description: Request changes on feat/428-leave-organization; heuristics on a sentence kept in state that another card makes untrue, and on a flag from the address that Back brings back
metadata:
  type: project
---

Verdict: request changes, branch feat/428-leave-organization (#428).

**How to apply:** For a sentence kept in component state after a refusal, do what it says to do, with the other cards of the same page, and see whether it is still on the screen beside the control it says is not there. For one status code turned into one sentence, act in two tabs in both orders: the other tab can have done the same thing. For a flag that a server page reads from `searchParams` and the client drops with `replaceState(window.history.state, …)`, note that Next keeps the old tree in the history entry, so follow a link away and press Back. A probe test can stay outside the tree: `--roots src --roots <scratch> --modulePaths node_modules`.
