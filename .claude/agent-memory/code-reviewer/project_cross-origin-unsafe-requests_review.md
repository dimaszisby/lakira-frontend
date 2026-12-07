---
name: cross-origin-unsafe-requests-review
description: Approve w/ warnings on the cross-origin refusal for unsafe methods (fix/251-cross-origin-unsafe-requests); heuristics for reviewing request-origin guards on route handlers
metadata:
  type: project
---

Verdict: approve with warnings, branch `fix/251-cross-origin-unsafe-requests` (uncommitted diff).

**How to apply:** For a guard function that normalizes then compares (host, origin, method), delete each normalization step in your head and ask which test fails; a lowercase-only fixture hides a missing `toLowerCase`, and default-port or IPv6 forms need their own cases. When a comment says a check runs "before X" (a 401, a body read), look for a test whose outcome differs by position; a case that passes either way proves nothing, and the sign-in path is one that cannot tell a check before the 401 from one after it. A new guard changes what a neighbouring branch means, so grep the rules and ADRs for sentences describing the old behaviour (here, a refresh-less request clearing cookies) and list them for the docs step. Enumerate every other unsafe-method route handler in `src/app/api` and make sure the ADR names why each unguarded one is out of scope. Check redirect-on-missing-credential changes for loops by finding every caller that can reach the route, not just the new exit.
