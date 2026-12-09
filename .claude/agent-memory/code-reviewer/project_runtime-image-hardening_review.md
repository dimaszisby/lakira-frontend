---
name: runtime-image-hardening-review
description: Review of fix/256-runtime-image-hardening (Dockerfile runtime stage, image-smoke checks 9 and 10, ADR-0060); what to probe in container-hardening diffs
metadata:
  type: project
---

Approve with warnings; branch fix/256-runtime-image-hardening (issue #256).

**How to apply:** For a hardening diff that removes or locks something in an image, name the noun each claim uses and grep what the image still holds under it (here the title said "no package manager" while `/sbin/apk` stays; the claim only held for the Node tools). Run the new smoke checks against both the old and the new image, and mutate each probe: a `touch` that fails for any reason counts as "cannot write" when stderr is thrown away, so show it passing vacuously on a missing path before calling the check sound. Ownership checks (`! -user root`) do not see group bits; list the effective writers by walking the tree as the runtime uid and compare with what the doc says. Treat "nothing else writes" as a claim about the code, and back it with a grep of the revalidate/ISR/fetch-cache surface rather than three probed routes. Removing files in a later layer does not shrink the image or hide them from layer-scoped scanners; a doc that plans an SBOM should say so. A cached `apk upgrade` layer is stale until the base digest changes, so a flag like `--pull` does not refresh it.
