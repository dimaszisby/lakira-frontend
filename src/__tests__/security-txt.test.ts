import { existsSync, readFileSync } from "fs";
import path from "path";

/**
 * `public/.well-known/security.txt` (RFC 9116) tells a finder where to report a vulnerability
 * without reading the repository (audit 2026-11-28, S-31, #254).
 *
 * The file expires by design. When its `Expires` date passes, this suite fails the unit gate:
 * an expired file is invalid, and renewing it is a one-line change, recorded in the S-31 row of
 * the audit's remediation tracker as well.
 */

const read = (...parts: string[]) => readFileSync(path.join(process.cwd(), ...parts), "utf8");

const SECURITY_TXT = read("public", ".well-known", "security.txt");
const SECURITY_MD = read("SECURITY.md");

/**
 * The tracker is upstream working material under `docs/internal/`, which `scripts/bootstrap-fork.sh`
 * removes from a fork (step 4), so it is read inside its case, and that case is skipped where the
 * folder is gone, as in `open-work-records.test.ts` (#219). The skip keys on the folder, not the
 * file: upstream, a moved tracker still fails.
 */
const HAS_INTERNAL = existsSync(path.join(process.cwd(), "docs", "internal"));
const TRACKER_PATH = [
  "docs",
  "internal",
  "audits",
  "security",
  "audit-2026-11-28",
  "remediation-tracker.md",
];

const fields = new Map(
  SECURITY_TXT.split("\n")
    .map((line) => /^([A-Za-z-]+):\s*(.+)$/.exec(line.trim()))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => [match[1], match[2]]),
);

const DAY_MS = 24 * 60 * 60 * 1000;

describe("security.txt", () => {
  it("names the reporting route SECURITY.md gives", () => {
    const reportingUrl = /\((https:\/\/github\.com\/[^)]+\/security\/advisories\/new)\)/.exec(
      SECURITY_MD,
    )?.[1];

    expect(reportingUrl).toBeDefined();
    expect(fields.get("Contact")).toBe(reportingUrl);
  });

  it("points its policy at SECURITY.md", () => {
    expect(fields.get("Policy")).toMatch(/^https:\/\/github\.com\/.+\/SECURITY\.md$/);
  });

  it("expires in the future but within a year, as RFC 9116 recommends", () => {
    const expires = Date.parse(fields.get("Expires") ?? "");
    const now = Date.now();

    expect(Number.isNaN(expires)).toBe(false);
    expect(expires).toBeGreaterThan(now);
    expect(expires - now).toBeLessThan(366 * DAY_MS);
  });

  (HAS_INTERNAL ? it : it.skip)(
    "records its expiry in the S-31 row of the remediation tracker",
    () => {
      const row = read(...TRACKER_PATH)
        .split("\n")
        .find((line) => line.startsWith("| S-31 |"));
      const date = fields.get("Expires")?.slice(0, 10);

      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(row).toContain(date);
    },
  );
});
