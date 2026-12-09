# ADR-0061 — CI scans the production image and publishes its SBOM; provenance waits for the deploy pipeline

- **Status:** Accepted
- **Date:** 2026-12-09
- **Related:** none superseded. It extends CI's `image` job, which builds and smoke-tests
  [ADR-0048](./adr-0048-the-production-image-is-built-per-environment.md)'s image, and scans the
  image [ADR-0060](./adr-0060-the-runtime-image-carries-no-node-package-manager-and-cannot-rewrite-its-files.md)
  hardened. Provenance is left to #194
- **Origin:** issue #258, under two days and so without a kit; security audit 2026-11-28, S-08,
  and the audit program's D-02

---

## Context

Nothing in CI scans the production image, lists what it contains, or records how it was built. The
`image` job in `.github/workflows/test.yml` builds the image and runs `scripts/image-smoke.sh`
against it, then stops. The 2026-11-28 audit measured the image once: its D-02 chose
`aquasec/trivy:0.76.2`, pinned by digest and run through Docker, and probe P-10 scanned a
`docker save` archive and wrote a CycloneDX SBOM. One snapshot does not keep an inventory (S-08).

The issue also asked for a provenance attestation on the image built on `main`. The image CI builds
is a test build: `scripts/image-smoke.sh` passes `127.0.0.1` URLs as build arguments, which
`next build` inlines, and nothing pushes it to a registry. It is never the image that runs. No
registry holds the frontend's image yet, and building and deploying the real one is #194, which
waits on a VPS and the production origins (#161, #166).

## Decision

**CI's `image` job scans the image it smoke-tests, with the audit's scanner.** After the smoke test
it saves the image with `docker save` and runs `aquasec/trivy:0.76.2`, pinned by digest, through
`docker run` against the archive:

- **An SBOM.** CycloneDX, uploaded as the workflow artifact `image-sbom` on every run whose smoke
  test passes. It is written before the scan, so a failing scan still leaves the inventory.
- **A gate.** The job fails on a high or critical advisory that has a fix
  (`--scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1`).

Trivy reads the archive's merged filesystem, so what a later layer removed is not reported: the npm
that ADR-0060 removes does not reappear. The job keeps `contents: read` and nothing more.

**The test image carries no provenance attestation.** Provenance belongs to the pipeline that
builds and publishes the deployed image, and is added to #194 (decided by the owner, 2026-12-09).

## Options considered

- **Scan and SBOM in the job that builds the image.** Chosen. The issue asks for a gate there, and
  the image is already built.
- **Attest the test image.** Rejected. An attestation for an image nobody runs vouches for nothing
  deployed, and reads as SLSA coverage the project does not have.
- **Build, push and attest a real image on `main`.** Rejected for now. It needs the production
  origins, which are undecided, and is the deploy pipeline's work (#194).
- **Mount the Docker socket into Trivy.** Rejected. It hands the scanner root on the runner's
  daemon; the archive is what P-10 used and needs nothing.
- **Trivy's GitHub Action.** Rejected. It runs third-party action code with the job's token; the
  image pinned by digest runs only the scanner, as `secret-scan` runs only a pinned binary.
- **Scan nightly instead.** Rejected. A pull request that adds an advisory with a fix would merge
  unseen.

## Consequences

- An advisory published after a merge can turn every open pull request red at once, as
  `security:audit` can. The response is a rebuild on a fixed base or an issue for the fix; no
  `.trivyignore` is added, and adding one would be its own decision.
- Trivy downloads its vulnerability database on each run, so the job depends on that download; a
  failed download fails the job, and re-running it is the response.
- Dependabot updates `uses:` lines, not an image named in an environment variable, so the scanner's
  digest stays at 0.76.2 until a pull request bumps it. The database it reads is current on every
  run, so an old scanner still sees new advisories.
- `--ignore-unfixed` also hides advisories that have no fixed version yet; the SBOM still lists the
  package.
- The SBOM describes the test build. Its packages are the production image's, built from the same
  `Dockerfile`; the inlined URLs differ.
- S-08 is partly fixed: scan and SBOM are done, provenance is not. SLSA Build L1 and L2 stay Not
  met until #194 attests the published image.
- The SBOM changes with every build, since `apk upgrade` takes what is current (ADR-0060).

## References

- Issue #258; `docs/internal/audits/security/audit-2026-11-28/remediation-tracker.md`, S-08;
  `docs/internal/audits/security/decisions.md`, D-02; `probe-log.md`, P-10
- `.github/workflows/test.yml`, the `image` job
- `docs/reference/production-image.md`
