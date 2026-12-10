/**
 * @jest-environment node
 */

import { execFileSync } from "child_process";

/**
 * Nothing in the app evaluates a string as code (audit 2026-11-28, S-21; #266).
 * The production CSP refuses eval when a page runs (ADR-0026); these three lint
 * rules refuse it when the code is written. This checks two things:
 *
 * - each rule resolves to an error for a file in every `src` layer, so a later
 *   config block cannot switch one off unseen;
 * - the real config flags the ways a string becomes code, and leaves a function
 *   passed to a timer alone.
 *
 * Jest cannot import the `.mjs` config, so a child process resolves and runs it
 * through ESLint's own API. A snippet is linted as if it were the text of an
 * existing file, because the typed rule needs a file the TypeScript program
 * knows.
 */

const IMPLIED_EVAL = "@typescript-eslint/no-implied-eval";
const RULES = ["no-eval", "no-new-func", IMPLIED_EVAL];
/** The core rule the typed one replaces; on as well, it would report every hit twice. */
const CORE_IMPLIED_EVAL = "no-implied-eval";

/** A file in each `src` layer, and the Cypress specs, which the same block covers. */
const LINTED_PATHS = [
  "src/components/ui/Probe.tsx",
  "src/features/probe/components/Probe.tsx",
  "src/app/(app)/probe/page.tsx",
  "src/lib/probe.ts",
  "src/services/api/probe.ts",
  "cypress/support/probe.ts",
];

/** Any file the TypeScript program includes; only its path is used. */
const HOST_FILE = "src/lib/csp.ts";

/** Each snippet and the rule that must flag it; `new Function` is also flagged by the typed rule. */
const FLAGGED: [code: string, rule: string][] = [
  ['export const a = eval("1");', "no-eval"],
  ['export const a = new Function("return 1");', "no-new-func"],
  ['setTimeout("document.title = 1", 0);', IMPLIED_EVAL],
  ['export const code = "document.title = 1";\nsetInterval(code, 1000);', IMPLIED_EVAL],
];

const ALLOWED = [
  "setTimeout(() => undefined, 0);",
  "export const run = (fn: () => void) => setInterval(fn, 1000);",
];

const SCRIPT = `
const { ESLint } = await import("eslint");
const [paths, rules, host, snippets] = JSON.parse(process.argv[1]);
const eslint = new ESLint({ cwd: process.cwd() });
const severities = {};
for (const path of paths) {
  const config = await eslint.calculateConfigForFile(path);
  severities[path] = rules.map((rule) => config.rules[rule]?.[0] ?? null);
}
const hits = [];
for (const code of snippets) {
  const [result] = await eslint.lintText(code, { filePath: host });
  hits.push(result.messages.filter((m) => m.fatal || rules.includes(m.ruleId)).map((m) => m.ruleId ?? "fatal"));
}
process.stdout.write(JSON.stringify({ severities, hits }));
`;

const { severities, hits } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      SCRIPT,
      JSON.stringify([
        LINTED_PATHS,
        [...RULES, CORE_IMPLIED_EVAL],
        HOST_FILE,
        [...FLAGGED.map(([code]) => code), ...ALLOWED],
      ]),
    ],
    // CI=true puts typescript-eslint in single-run mode, where the first lint of
    // HOST_FILE parses the file on disk instead of the snippet; off, every lint
    // parses the text it is given.
    { cwd: process.cwd(), encoding: "utf8", env: { ...process.env, TSESTREE_SINGLE_RUN: "false" } },
  ),
) as { severities: Record<string, unknown[]>; hits: string[][] };

// ESLint reports a resolved severity as a number: 0 is "off", 2 is "error".
const OFF = 0;
const ERROR = 2;

describe("the rules that forbid evaluating a string as code", () => {
  it.each(LINTED_PATHS)("are errors for %s, with the core no-implied-eval off", (path) => {
    expect(severities[path]).toEqual([...RULES.map(() => ERROR), OFF]);
  });

  it.each(FLAGGED.map(([code, rule], i) => [code, rule, hits[i]] as const))(
    "flag %s with %s",
    (_code, rule, found) => {
      expect(found).not.toContain("fatal");
      expect(found).toContain(rule);
    },
  );

  it.each(ALLOWED.map((code, i) => [code, hits[FLAGGED.length + i]] as const))(
    "leave %s alone",
    (_code, found) => {
      expect(found).toEqual([]);
    },
  );
});
