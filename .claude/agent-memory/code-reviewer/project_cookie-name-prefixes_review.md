---
name: cookie-name-prefixes-review
description: Approve w/ warnings on fix/261-cookie-name-prefixes; when a constant is split by audience (browser vs upstream), trace every consumer and check docs/ADR the code cites
metadata:
  type: project
---

Verdict: approve with warnings, branch fix/261-cookie-name-prefixes (issue #261, S-14).

**How to apply:** When one shared name constant is split into a browser-facing and an upstream-facing value, enumerate every importer of the old constant by grep over the whole tree (src, scripts, cypress, rules, how-tos) and classify each as browser or upstream, rather than trusting the diff's file list; the unchanged files (revive route, proxy route read sites) are where a missed switch would hide. A grep-scan test that bans old literals only protects source it scans, so check which directories it skips and whether a mutation (swap a constant back) is caught by a behavioural test instead. Prefix claims need care: `__Host-` stops sibling-subdomain planting, `__Secure-` only demands Secure, so comments and the ADR must not imply the refresh cookie gets the same protection. Code comments that cite an ADR number that has no file yet are a finding, and numbers collide in meaning with the sibling repo's ADRs (generated backend types cite their own ADR-0062). Rules and reference docs that name cookies by value (security.md table, routes-and-proxy.md) go stale on a rename; grep for the literal before calling the docs step done. A cookie-jar library that rejects Secure cookies on http (tough-cookie 5 does, prefix or not) is not evidence about Cypress; a skipped stack e2e stays a named residual risk.
