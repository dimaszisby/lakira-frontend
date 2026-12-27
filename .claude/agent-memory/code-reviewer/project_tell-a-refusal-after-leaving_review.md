---
name: tell-a-refusal-after-leaving-review
description: Approve w/ warnings on fix/420-tell-a-refusal-after-leaving; heuristics on controls that give the focus back, and on state that lives at the root
metadata:
  type: project
---

Verdict: approve with warnings, branch fix/420-tell-a-refusal-after-leaving (#420, #407, ADR-0087).

**How to apply:** When a control that goes away gives the focus back to `relatedTarget` or to an earlier `activeElement`, try it with two of that control on the screen: the remembered element can be the other one, which is going away too, and `isConnected` stays true for it during an exit animation. `focus()` on something that cannot take it does nothing and throws nothing, so look for a check that the focus moved. When a handler exists for one browser only, such as `onPointerDown` for Safari, delete it and ask which test fails: user-event and Chrome focus a pressed button, so the other handler hides it. For anything kept at the root and until it is closed, follow it through an expired session as well as sign-out: only sign-out and an organization switch load a new document, and `/login` and the sign-in after it are soft.
