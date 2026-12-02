---
name: dependency-audit-lockfile-fix-review
description: Review of chore/247-dependency-audit-2026-12-01 (npm audit fix, lockfile only plus two source edits); approve with nits
metadata:
  type: project
---

Verdict: APPROVE with nits. Branch `chore/247-dependency-audit-2026-12-01`, issue #247.

How to apply: when a lockfile-only advisory fix lands, diff the lockfile by script (every changed or new entry: dev/devOptional flag, `hasInstallScript`, `resolved` host, engines vs `.nvmrc`), not by reading the hunks. Removing a hoisted transitive package is the moment phantom dependencies break, so grep imports AND string-named config references against `package.json` with a script, and treat a type-only JSDoc reference as a nit. When a test swaps its file-walking library, check the test still fails on an empty match set, since an empty walk passes vacuously.
