---
name: project-proxy-cors-headers-review
description: Review of fix/252-proxy-cors-headers (proxy strips access-control-* from relayed responses); approve with suggestions
metadata:
  type: project
---

Verdict: approve with suggestions, branch `fix/252-proxy-cors-headers` (issue #252, ADR-0057).

**How to apply:** When a fix removes a header family from a relayed response, check three things the author's tests tend not to cover. (1) Sibling families the same upstream middleware sets: read the upstream's pipeline (here helmet defaults, `Cross-Origin-*`) and say in the ADR why they were left, so the next reader does not reopen it. (2) Every early-return path in the handler: own-built responses are safe only if none copies upstream headers, so grep the handler for `new Headers(response.headers)` and for each `return` rather than trusting the ADR's list of status codes, which can omit one (the 500 for an unconfigured base URL was missing). (3) Under an embargoed fix, the ADR Context section describes the change, but "now grants nothing" and "no longer changes" sentences in Consequences state the old behaviour; flag those as the precondition leak, and ask for the forward-looking wording ("grants nothing"). Mutation-check the tests by asking which of the new tests would fail against the unchanged route: a "headers still kept" test passes before and after and is a regression guard, not a fix proof, which is fine if the ADR or the PR says so.
