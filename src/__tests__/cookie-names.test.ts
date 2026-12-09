/**
 * @jest-environment node
 */

import { readdirSync, readFileSync } from "fs";
import path from "path";

import {
  BACKEND_REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_PATH,
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from "@/constants/app";

/**
 * The session cookies carry name prefixes the browser enforces (ADR-0062, S-14 of the 2026-11-28
 * audit). This holds the names to their prefixes' rules, and keeps every source file on the
 * constants: a file that spells an old name reads or writes a cookie the browser no longer has.
 * `scripts/` is out of its scope; `scripts/perf/signed-in-session.ts` keeps its own copy of the
 * session cookie's name, held by `perf-signed-in-session.test.ts`.
 */

const SRC = path.join(process.cwd(), "src");
const OLD_NAME = /["'`](lakira_token|lakira_refresh)["'`=]/;

/** Source only: tests, the constants that define the names, and the generated API types aside. */
const isScanned = (file: string) =>
  /\.(ts|tsx)$/.test(file) &&
  !file.includes(`${path.sep}__tests__${path.sep}`) &&
  !file.includes(`${path.sep}types${path.sep}api${path.sep}generated${path.sep}`) &&
  !file.endsWith(path.join("constants", "app.ts"));

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? sourceFiles(full) : [full];
  });

describe("the session cookies' names (ADR-0062)", () => {
  it("gives the session cookie __Host-, whose rules its attributes meet", () => {
    expect(SESSION_COOKIE_NAME.startsWith("__Host-")).toBe(true);
    expect(SESSION_COOKIE_OPTIONS.secure).toBe(true);
    expect(SESSION_COOKIE_OPTIONS.path).toBe("/");
    expect(SESSION_COOKIE_OPTIONS).not.toHaveProperty("domain");
  });

  it("gives the refresh cookie __Secure-, since __Host- would widen its path to /", () => {
    expect(REFRESH_COOKIE_NAME.startsWith("__Secure-")).toBe(true);
    expect(REFRESH_COOKIE_PATH).not.toBe("/");
  });

  it("keeps the backend's own name for its refresh cookie, which is the API contract", () => {
    expect(BACKEND_REFRESH_COOKIE_NAME).toBe("lakira_refresh");
  });

  it("leaves no source file spelling an old cookie name", () => {
    const offenders = sourceFiles(SRC)
      .filter(isScanned)
      .filter((file) => OLD_NAME.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(process.cwd(), file));

    expect(offenders).toEqual([]);
  });
});
