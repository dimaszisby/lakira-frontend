---
name: dialog-left-once-review
description: Approve w/ warnings on fix/413-back-while-a-dialog-saves; heuristics on router calls that fire without a press
metadata:
  type: project
---

Verdict: approve with warnings, branch fix/413-back-while-a-dialog-saves (#413, ADR-0086).

**How to apply:** When a change calls `router.refresh()` or `router.replace()` from an answer, a timer or a listener, ask what can be on the screen at that moment, not only what the change expects there. A refresh gives every prop that a server component built a new identity, so a form that runs `reset(defaults)` in an effect on that prop loses what was typed; a test whose form has a `null` initial record cannot see it. A replace drops a navigation that is loading, so look for `isNavigationOnItsWay()` before it. For a "has it been left" flag set only in a mount effect, look for a way back to the same mounted component, such as Forward before the Back has rendered.
