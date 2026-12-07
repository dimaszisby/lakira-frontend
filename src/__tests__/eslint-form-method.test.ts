/**
 * @jest-environment node
 */

import * as parser from "@typescript-eslint/parser";
import { execFileSync } from "child_process";
import { Linter } from "eslint";

/**
 * Every `<form>` declares `method="post"` (ADR-0058). `eslint.config.mjs`
 * enforces that with a
 * `no-restricted-syntax` selector. This checks two things:
 *
 * - the selector reaches a component file in each directory the rule covers. A
 *   later config block that sets `no-restricted-syntax` replaces the whole list,
 *   so a new block could drop it without anyone noticing;
 * - it flags a form with no method or another method, and leaves a posting form
 *   alone, whatever its children carry.
 *
 * Jest cannot import the `.mjs` config, so a child process resolves it through
 * ESLint's own API.
 */

const COMPONENT_PATHS = [
  "src/components/ui/Probe.tsx",
  "src/components/layout/Probe.tsx",
  "src/features/probe/components/Probe.tsx",
  "src/app/(app)/probe/page.tsx",
];

const RESOLVE_SCRIPT = `
const { ESLint } = await import("eslint");
const eslint = new ESLint({ cwd: process.cwd() });
const out = {};
for (const path of JSON.parse(process.argv[1])) {
  const config = await eslint.calculateConfigForFile(path);
  out[path] = config.rules["no-restricted-syntax"];
}
process.stdout.write(JSON.stringify(out));
`;

type RuleEntry = Linter.RuleEntry;

const resolved = JSON.parse(
  execFileSync(
    process.execPath,
    ["--input-type=module", "-e", RESOLVE_SCRIPT, JSON.stringify(COMPONENT_PATHS)],
    { cwd: process.cwd(), encoding: "utf8" },
  ),
) as Record<string, RuleEntry | undefined>;

const FORM_METHOD_RULE = /^Give every <form> method="post"/;

const linter = new Linter({ configType: "flat" });

const formMethodHits = (code: string, rule: RuleEntry) => {
  const messages = linter.verify(
    code,
    [
      {
        files: ["**/*.tsx"],
        languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
        rules: { "no-restricted-syntax": rule },
      },
    ],
    { filename: "Probe.tsx" },
  );
  // A snippet that fails to parse reports nothing, which would pass every
  // "leaves alone" case without testing it.
  expect(messages.filter((m) => m.fatal)).toEqual([]);
  return messages.filter((m) => FORM_METHOD_RULE.test(m.message));
};

const featureRule = resolved["src/features/probe/components/Probe.tsx"];

describe("the rule that every form posts", () => {
  it.each(COMPONENT_PATHS)("is configured for %s", (path) => {
    const entry = resolved[path];
    expect(Array.isArray(entry)).toBe(true);
    const messages = (entry as unknown[])
      .slice(1)
      .map((option) => (option as { message?: string }).message ?? "");
    expect(messages.filter((m) => FORM_METHOD_RULE.test(m))).toHaveLength(1);
  });

  it.each([
    "const A = () => <form noValidate onSubmit={submit}><input name='email' /></form>;",
    "const A = () => <form method='get' onSubmit={submit}></form>;",
    "const A = () => <form method={verb} onSubmit={submit}></form>;",
    "const A = (props: Props) => <form {...props}></form>;",
    // Stricter than HTML, which ignores the case: one spelling, the one the message names.
    'const A = () => <form method="POST"></form>;',
    "const A = () => <form onSubmit={submit}><button formMethod='post' method='post' /></form>;",
  ])("flags %s", (code) => {
    expect(formMethodHits(code, featureRule as RuleEntry)).toHaveLength(1);
  });

  it.each([
    'const A = () => <form method="post" noValidate onSubmit={submit}></form>;',
    "const A = () => <form method='post'><input name='password' /></form>;",
    "const A = () => <div method='get'><span /></div>;",
  ])("leaves %s alone", (code) => {
    expect(formMethodHits(code, featureRule as RuleEntry)).toHaveLength(0);
  });
});
