---
name: image-scan-and-sbom-review
description: Review of the CI image scan + SBOM change (#258, branch ci/258-image-scan-and-sbom); verdict request changes
metadata:
  type: project
---

Verdict: request changes (one failing format gate, one acceptance criterion dropped without its new home existing yet) on branch `ci/258-image-scan-and-sbom`, issue #258.

**How to apply:** When a workflow change arrives as a patch file because a hook protects the target, never trust "Prettier passes on the draft": apply the patch to a scratch copy and run the repo's own `prettier --stdin-filepath .github/workflows/<file>` from the repo root, since a hand-wrapped long flow sequence passes at the default 80 columns and fails at this repo's `printWidth: 100`. When a PR narrows an issue's acceptance criteria (here provenance deferred to another issue), read the receiving issue's current body: the ADR may say "added to #N" while #N does not yet say it, and `Closes` on the narrowed issue then loses the criterion. For scanner-in-container steps, prove claims by running them against a Docker volume, not a bind mount from a scratch dir (Docker Desktop does not share `/private/tmp`, so a bind mount shows an empty directory). Check which run downloads the DB, who owns the output files, and that the "unconditional" `if:` on an upload is actually reachable given step order.
