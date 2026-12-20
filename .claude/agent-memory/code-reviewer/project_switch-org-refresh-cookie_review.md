---
name: switch-org-refresh-cookie-review
description: Review of fix/305-switch-org-refresh-cookie (proxy stops forwarding the browser Cookie header, sends lakira_refresh to switch-org only); verdict approve with warnings
metadata:
  type: project
---

Verdict: approve with warnings, branch fix/305-switch-org-refresh-cookie (issue #305), uncommitted diff.

**How to apply:** When a change cites an ADR number in code comments and tests, `ls docs/explanation/decisions | grep NNNN` before accepting it: the comments can name an ADR the author means to write later, and a grep for the number across the tree shows only the citing files. When a proxy stops forwarding a request header wholesale, prove the dependents are gone by listing every `in: cookie` / `in: header` parameter and every `securitySchemes` entry in the contract (here: three cookie params, bearer only), then confirm server-side callers that build the header (`serverHeaders.ts`) are read by the proxy through `request.cookies`, not passed through. For a value copied from a decoded cookie into an outbound header, probe it: Next percent-decodes cookie values, so `%0D%0A` reaches `Headers.set`, which throws; inside the proxy's try block that becomes a 502 plus a `logger.error` that quotes the value. A walk over the contract that reads only inline `parameters` misses `$ref` and path-level ones; check whether the contract uses them today before calling it complete. Rotation retries: reason through which request redeems the cookie first (bearer check runs before rotation, so an expired-bearer 401 spends nothing) before accepting or rejecting a "retry must carry the rotated token" design. Reference docs (`routes-and-proxy.md` header list) and rules files go stale on a header-policy change; list them as owed, since docs follow review.
