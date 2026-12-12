/**
 * @jest-environment node
 */

import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

import { SENSITIVE_KEY_PATTERN } from "@/lib/logger";

/**
 * `docs/reference/log-events.md` lists every event the server logs (audit
 * 2026-11-28, S-24; ASVS 16.1.1; kit `security-logging`, AC-1). An inventory
 * nobody checks drifts the first time an event is added, so this compares its
 * table with every `logger.<level>(...)` and `log("<level>", ...)` call in
 * `src/`, by name and level. Fields are left to review.
 */

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const DOC = join(ROOT, "docs/reference/log-events.md");
/** The logger's own definitions pass a variable name through; they are not events. */
const LOGGER = join(SRC, "lib/logger.ts");

const LEVELS = "debug|info|warn|error";
const NAME = `"([^"]+)"|([A-Z][A-Z0-9_]*)`;

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) ? [path] : [];
  });

const files = sourceFiles(SRC).filter((file) => file !== LOGGER);
const sources = files.map((file) => ({ file, text: readFileSync(file, "utf8") }));

/** Every `export const NAME = "value"` in `src/`, to resolve an event named by constant. */
const constants = new Map(
  sources.flatMap(({ text }) =>
    [...text.matchAll(/export const ([A-Z][A-Z0-9_]*) = "([^"]+)"/g)].map(
      ([, name, value]) => [name, value] as const,
    ),
  ),
);

type Found = { event: string; level: string; where: string };

const scan = (text: string, where: string) => {
  const events: Found[] = [];
  const unnamed: string[] = [];
  const calls = [
    ...text.matchAll(new RegExp(`logger\\.(${LEVELS})\\(\\s*(?:${NAME})?`, "g")),
    ...text.matchAll(new RegExp(`\\blog\\(\\s*"(${LEVELS})"\\s*,\\s*(?:${NAME})?`, "g")),
  ];
  for (const [, level, literal, constant] of calls) {
    const event = literal ?? (constant ? constants.get(constant) : undefined);
    if (event) events.push({ event, level, where });
    else unnamed.push(`${where}: a ${level} call whose name is not a literal or a constant`);
  }
  return { events, unnamed };
};

const scanned = sources.map(({ file, text }) => scan(text, relative(ROOT, file)));
const inCode = scanned.flatMap((result) => result.events);

/** The `| \`event\` | level |` rows of the "Events" section. */
const doc = readFileSync(DOC, "utf8");
const eventsSection = doc.split(/^## /m).find((section) => section.startsWith("Events")) ?? "";
const inDoc = [
  ...eventsSection.matchAll(new RegExp(`^\\| \`([^\`]+)\`\\s*\\| (${LEVELS})\\s*\\|`, "gm")),
].map(([, event, level]) => `${event} ${level}`);

const pairs = (found: Found[]) => [...new Set(found.map((f) => `${f.event} ${f.level}`))].sort();

describe("docs/reference/log-events.md", () => {
  it("is read: the code has events and the page has rows", () => {
    expect(inCode.length).toBeGreaterThan(30);
    expect(inDoc.length).toBeGreaterThan(30);
  });

  it("names every event the code logs, at the level it logs it", () => {
    const documented = new Set(inDoc);
    const missing = pairs(inCode).filter((pair) => !documented.has(pair));
    expect(missing).toEqual([]);
  });

  it("names no event the code does not log", () => {
    const logged = new Set(pairs(inCode));
    const stale = inDoc.filter((pair) => !logged.has(pair));
    expect(stale).toEqual([]);
  });

  // A field whose name the logger redacts is never readable, however the page
  // describes it; two were, before this test (review, kit security-logging).
  it("documents no field the logger would redact by its name", () => {
    const fields = [...eventsSection.matchAll(/^\|[^|]+\|[^|]+\|([^|]+)\|/gm)].flatMap(([, cell]) =>
      [...cell.matchAll(/`([^`]+)`/g)].map(([, field]) => field),
    );
    expect(fields.length).toBeGreaterThan(30);
    expect(fields.filter((field) => SENSITIVE_KEY_PATTERN.test(field))).toEqual([]);
  });

  it("lists each event once", () => {
    expect(inDoc.length).toBe(new Set(inDoc).size);
  });

  it("finds every call by name", () => {
    expect(scanned.flatMap((result) => result.unnamed)).toEqual([]);
  });

  // The checks above are only as good as the scan.
  it("reads literal, constant and unnamed calls the way it should", () => {
    constants.set("PROBE_EVENT", "probe.constant");
    const probe = scan(
      'logger.warn("probe.literal", {});\nlogger.info(PROBE_EVENT);\nlogger.error(message);\nlog("debug", "probe.direct");',
      "probe.ts",
    );
    constants.delete("PROBE_EVENT");
    expect(probe.events.map((f) => `${f.event} ${f.level}`)).toEqual([
      "probe.literal warn",
      "probe.constant info",
      "probe.direct debug",
    ]);
    expect(probe.unnamed).toHaveLength(1);
  });
});
