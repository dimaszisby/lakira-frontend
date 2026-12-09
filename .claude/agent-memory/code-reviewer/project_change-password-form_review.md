---
name: change-password-form-review
description: Approve w/ warnings on feat/262-change-password-form plus a contract sync; heuristics on behaviour covered only by code shape, and tightened contract constraints
metadata:
  type: project
---

Verdict: approve with warnings, branch feat/262-change-password-form (change-password form plus OpenAPI snapshot sync).

**How to apply:** When a new feature depends on shared infrastructure behaving a certain way for its path (here, the proxy re-issuing a refresh cookie from any response), read the infrastructure to confirm it does, then grep its tests for the path class, not just the claim. A test comment that says "tested in X" is a claim to verify: X may cover only the sibling case (login), so the new dependency is held up by code shape alone and an e2e that cannot observe the failure (a token outliving the change) will stay green. On a contract-sync diff, check whether the changed constraints (maxLength, pattern, minLength) have a hand-written Zod twin: generated types do not carry them, so "types unchanged" proves nothing, and `forms-and-validation.md` says the Zod schema is updated by hand when the backend tightens. Run the changed integration suites yourself with the integration config; the act() warnings printed by the account page suite come from other components and need a baseline run before attributing them to the diff. A stack e2e that was not run is reported as skipped, and any status it asserts on a path the author did not exercise (a 401 for a wrong login) is an assumption to name.
