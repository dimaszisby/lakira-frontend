---
name: workflow-token-scope-review
description: Review of #259 (branch ci/259-workflow-token-scope), approve w/ nit; workflow change reviewed as a patch outside the tree
metadata:
  type: project
---

Approve with a nit: workflow-level `contents: read` plus `persist-credentials: false` on every checkout (#259, branch ci/259-workflow-token-scope).

**How to apply:** When a workflow change is handed over as a patch (hook-protected files), apply it to a copy in the scratchpad with `git apply -p1` and review the result, not the hunks. Tightening a token or credential default is judged by what each step does after checkout: grep run steps and local composite actions and scripts for `git` and `gh` subcommands that touch the network or need auth. Local-only git (`ls-files`, `mv`, `rev-parse`, `gitleaks git .`) is unaffected, and a `gh` step that sets its own `GH_TOKEN` env does not read `.git/config`. `upload-artifact` and cache use the runtime token, not `GITHUB_TOKEN` permissions. Count the claim ("N of N") by grep across all workflows, including the one that was already compliant. Be wary of prose saying the token sits "in `.git/config`": newer checkout majors store it elsewhere and reference it from config, so check the pinned version before endorsing the wording.
