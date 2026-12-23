# ADR-0071 — The production base image is pinned by version and digest, and Dependabot proposes updates

- **Status:** Accepted
- **Date:** 2026-12-24
- **Related:** amends [ADR-0048](./adr-0048-the-production-image-is-built-per-environment.md),
  decision 1, which took `node:24-alpine` by tag; follows
  [ADR-0018](./adr-0018-node-24-runtime-pinned-in-nvmrc.md) for the Node major
- **Origin:** issue #257, under two days and so without a kit; security audit 2026-11-28, S-07

---

## Context

Both stages of the `Dockerfile` started from `node:24-alpine`. Whoever publishes that tag can point
it at another image, and does so for every Node release and Alpine rebuild. Two builds of one commit
could therefore start from different images, and nothing recorded which (S-07; OWASP Top 10:2025 A08,
CWE-494).

The tag had one advantage: `docker build --pull` picked up Node's security releases with no one
acting. A digest stops that, so something else has to bring them.

Two facts, checked on 2026-12-23, shape how:

- **Nothing in CI would notice a vulnerable Node.** The Trivy gate (ADR-0061) reads the packages it
  can list, and the image's SBOM lists 41 components without Node itself, which the base image
  installs as a plain binary. Node 24 had two security releases in the two months before this record:
  24.22.3 and 24.24.0.
- **Dependabot treats a digest-only update differently from a version bump.** Its Docker updater has
  a feature flag, `docker_digest_only_update_suppression`, that skips an update when a versioned tag
  stays the same and only its digest changes. The flag was not in effect: Dependabot was still
  opening such pull requests in public repositories that day.

## Decision

The owner chose, on 2026-12-24, to pin by digest and let Dependabot propose the updates.

1. **The `Dockerfile` names its base once, by full version and digest:**
   `FROM node:<version>-alpine@sha256:<digest> AS base`. The build and runtime stages both start from
   `base`, so they cannot differ. The digest is the multi-platform index's, not one platform's.
2. **Dependabot's `docker` ecosystem proposes updates weekly** against `dev`, and CI's `image` job
   builds, smoke-tests and scans each one.
3. **It proposes no new Node major.** `.nvmrc` decides the major (ADR-0018), and the smoke test still
   fails an image whose major differs from it.

## Options considered

- **Pin the digest beside the short tag, `24-alpine@sha256:…`.** Rejected. That tag never changes
  within a major, so every update is digest-only. If Dependabot turns its flag on, the updates stop
  and nothing reports it. The pull request titles would also name a hash instead of a Node version.
- **Keep the tag, and rely on the image scan and the SBOM.** Rejected. The scan does not see Node,
  and the SBOM of one build does not make the next one start from the same image.
- **Pin by digest and bump by hand.** Rejected. A missed bump holds back a security release, and
  nothing would point it out.
- **Let Dependabot propose Node majors too.** Rejected. A major also changes `.nvmrc`, `engines` and
  `@types/node`, so its pull request would always fail the smoke test.

ADR-0018 rejected an exact patch version in `.nvmrc` because it would need a bump by hand for every
security release. That still holds there: `.nvmrc` stays `24`. Here Dependabot does the bump, and a
digest fixes the patch version whether or not the tag names it.

## Consequences

- **An open base-image pull request may be a held-back security fix,** and it is the only signal of
  one. Merge it promptly. A fix can wait up to a week for its pull request; an urgent one is bumped by
  hand (`docs/reference/production-image.md` § Updating the base image).
- The owner merges about two or three more small pull requests a month.
- Alpine's packages are not held back. The runtime stage still runs `apk upgrade` at build time
  (ADR-0060), so two builds of one commit can still differ in those packages.
- CI and a laptop can run another 24.x patch than the image, as ADR-0018 already accepts.
- Moving to a new Node major now also means changing the `FROM` line, version and digest together.
- `scripts/image-smoke.sh` no longer passes `--pull`, which has nothing to refresh under a digest.
- The Trivy image that CI's `image` job runs is named in a workflow variable, which Dependabot does
  not read. It is still bumped by hand (ADR-0061).

## References

- Issue #257; `docs/internal/audits/security/audit-2026-11-28/findings-log.md`, S-07
- [Dependabot's Docker update checker](https://github.com/dependabot/dependabot-core/blob/main/docker/lib/dependabot/docker/update_checker.rb),
  `digest_only_update_suppressed?` and `filter_ignored`
- `Dockerfile`, `.github/dependabot.yml`, `scripts/image-smoke.sh`
