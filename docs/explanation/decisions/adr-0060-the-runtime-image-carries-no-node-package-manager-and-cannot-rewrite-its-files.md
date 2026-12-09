# ADR-0060 — The runtime image carries no Node package manager and cannot rewrite its own files

- **Status:** Accepted
- **Date:** 2026-12-09
- **Related:** none superseded. It hardens the runtime stage of
  [ADR-0048](./adr-0048-the-production-image-is-built-per-environment.md)'s image; the base image's
  pin is #257's decision
- **Origin:** issue #256, under two days and so without a kit; security audit 2026-11-28, S-05
  and S-06

---

## Context

The runtime stage of the `Dockerfile` starts from `node:24-alpine`, adds `dumb-init`, and copies
the standalone server, `.next/static` and `public`. Two findings of the 2026-11-28 audit concern
what that left in place:

- **S-05.** The base image bundles npm, npx, corepack and yarn, which `node server.js` never runs.
  Trivy (P-10) found the image's only vulnerable Node packages in that npm, and high advisories with
  fixes in Alpine packages the build had not picked up.
- **S-06.** The copies were made with `--chown=node:node`, so the user the server runs as owned the
  files it serves (P-11).

Measured on 2026-12-09 with the audit's scanner (`aquasec/trivy:0.76.2`, P-10's procedure), the
image built from `dev` before this change carried 28 advisories, 22 of them high, all in npm's
bundled `tar`. The base had meanwhile moved to Alpine 3.25.0, which had none, so on that date
the `apk upgrade` below changed nothing; it is there for the next advisory between base rebuilds.

Run with the files root-owned, the server writes one path: `.next/cache`, where `/_next/image`
keeps what it resizes. Anyone can request that endpoint, and without a writable directory each
request, even one it refuses, logs an unhandled rejection. Nothing else writes today: `src/` has no
`revalidate`, `unstable_cache`, `"use cache"`, `generateStaticParams` or forced caching, and a
read-only root filesystem with tmpfs at `/tmp` and `/app/.next/cache` serves pages, assets and
redirects without a write error.

## Decision

**The runtime stage carries no Node package manager.** npm, npx, corepack and yarn are removed in
the same layer that installs `dumb-init`. Alpine's `apk` stays; it needs root, which the server is
not. The build stage keeps npm; nothing from it ships but the build's output.

**The runtime stage takes Alpine's fixes at build time**, with `apk upgrade --no-cache`, rather
than when the base tag is next rebuilt.

**Root owns the app's files, and no one else can write them.** The build stage drops group and
other write from what ships, so the copies are not writable by a process that runs as uid 1000 in
group root either, as some platforms run containers. The one directory the server owns is
`.next/cache`.

`scripts/image-smoke.sh` checks both: no Node package manager is on the `PATH` and
`/usr/local/lib/node_modules` is gone (check 9); nothing under `/app` but `.next/cache` belongs to
another user than root or is writable by group or others, uid 1000 is refused permission to write
the server's files, and can write the cache (check 10).

## Options considered

- **Remove the package managers and upgrade in place.** Chosen. The smallest change to an image
  whose shape ADR-0048 settled.
- **A distroless Node base.** Rejected for now. It has no `apk` to take fixes and no `dumb-init`,
  and the smoke test's checks run through `sh`. Which base image the stage starts from, and how it
  is pinned, is #257's decision.
- **Wait for a rebuilt `node:24-alpine`.** Rejected. It arrived this time, but an image built in
  between ships the advisories, and the npm advisories stay whatever the base carries.
- **Keep the files node-owned and rely on a read-only root filesystem.** Rejected. That is set where
  the container runs, in lakira-backend's Compose stack, and nothing here could check it.
- **No writable path at all.** Rejected. `/_next/image` would log an unhandled rejection for every
  request to it. Turning the optimizer off, which the app does not use, belongs with trimming the
  server's surface (#254), not here.

## Consequences

- Two builds of one commit can differ in their Alpine packages, since `apk upgrade` takes what is
  current. A digest pin (#257) fixes the base, not the upgrade. A local build reuses its layer
  cache, so a cached upgrade layer can be stale; CI builds without one.
- A read-only root filesystem works with tmpfs at `/tmp` and `/app/.next/cache`. Setting it is
  lakira-backend's, in the Compose stack, with the container's capabilities and limits.
- The removals are a later layer, so the base layers still hold npm and yarn and the image is no
  smaller. Trivy scans the merged filesystem and finds nothing; a scanner or SBOM that lists each
  layer would still show npm's `tar`. Nothing scans the image routinely yet; that, the SBOM and
  provenance are #258, which should scan the squashed filesystem as P-10 did.
- If a route later revalidates or caches fetches, Next writes under `.next/server`, which is
  root's, and fails at run time with `EACCES`. Adding that means giving the server that path too,
  and widening check 10's exception.
- Debugging inside a running container cannot install anything with npm. That is the point.

## References

- Issue #256; `docs/internal/audits/security/audit-2026-11-28/remediation-tracker.md`, S-05 and
  S-06; `probe-log.md`, P-10 and P-11
- `Dockerfile`, the runtime stage; `scripts/image-smoke.sh`, checks 9 and 10
- `docs/reference/production-image.md`
