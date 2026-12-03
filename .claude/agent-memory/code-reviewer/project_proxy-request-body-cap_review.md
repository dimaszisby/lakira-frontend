---
name: proxy-request-body-cap-review
description: Approve w/ warnings on the proxy request-body cap branch (fix/250-proxy-request-body-cap); heuristics for reviewing a fix to a still-embargoed security finding
metadata:
  type: project
---

Verdict: approve with warnings, branch `fix/250-proxy-request-body-cap`.

**How to apply:** When a fix lands in a public repo ahead of its advisory, grep the whole diff (code comments, test titles and fixture names, ADR context, rule text) for sentences that state the attacker's precondition or which mitigations fail to apply; the fix itself is usually clean and the prose is where the disclosure leaks. Ask for the neutral form: state the invariant the code now holds, not what the old code allowed. For a size cap that has both a declared-length refusal and a streamed count, check that at least one test declares a length over the cap with a small real body; a test whose body is really over the cap passes with either mechanism deleted, so only the unit-level case guards the cheap path. Before accepting "nothing else buffers" claims, grep every body read (`arrayBuffer`, `text`, `json`, `formData`) in the route and its helpers and separate request-side reads from backend-response reads. Check the ADR's factual premises against the repo itself (matcher exclusions, contract schema, content types), not just the code.
