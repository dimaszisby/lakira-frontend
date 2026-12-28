---
name: waiting-invites-review
description: Request changes on feat/424-waiting-invites; heuristics on refusals checked against the backend's other reasons, and on browser specs whose ready-marker the server still draws
metadata:
  type: project
---

Verdict: request changes, branch feat/424-waiting-invites (#424, #394, ADR-0090).

**How to apply:** When a browser spec proves something by a refusal ("the link no longer works", so expect a 4xx), read the backend use case for every other reason it refuses that same request, and ask whether the spec's caller already meets one; a generic answer hides which. Do the same for a sentence the app shows on a 404: list each way the backend gets there and read the sentence against each. When a part of a page moves from the server's HTML to something drawn after a request, find the older specs that wait only for what the server still draws, such as the `h1`: they now measure or run axe before the part is there. For a "long text fits" test, check that the text has no hyphen to break at and that the measurement sees text that runs out of its box: `getBoundingClientRect` on a block does not, `scrollWidth` does.
