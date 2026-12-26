/**
 * @jest-environment node
 */

import * as parser from "@typescript-eslint/parser";
import { execFileSync } from "child_process";
import { Linter } from "eslint";

/**
 * A query has no retry rule of its own (ADR-0077): `src/services/api/api.ts` is the only place that
 * sends a failed request again. `eslint.config.mjs` enforces that with a `no-restricted-syntax`
 * selector. This checks two things:
 *
 * - the selector reaches the files that hold queries. A later config block that sets
 *   `no-restricted-syntax` replaces the whole list, so a new block could drop it without anyone
 *   noticing;
 * - it flags a rule or a number of tries, and leaves `retry: false` and an error boundary's `retry`
 *   alone.
 *
 * Jest cannot import the `.mjs` config, so a child process resolves it through ESLint's own API.
 */

const QUERY_PATHS = [
  "src/app/providers.tsx",
  "src/features/probe/hooks/list.query.ts",
  "src/features/probe/components/Probe.tsx",
  "src/lib/cursor/useProbe.ts",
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
    ["--input-type=module", "-e", RESOLVE_SCRIPT, JSON.stringify(QUERY_PATHS)],
    { cwd: process.cwd(), encoding: "utf8" },
  ),
) as Record<string, RuleEntry | undefined>;

const RETRY_RULE = /^Only src\/services\/api\/api\.ts sends/;

const linter = new Linter({ configType: "flat" });

const retryHits = (code: string, rule: RuleEntry) => {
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
  return messages.filter((m) => RETRY_RULE.test(m.message));
};

const hookRule = resolved["src/features/probe/hooks/list.query.ts"];

describe("the rule that no query has a retry of its own", () => {
  it.each(QUERY_PATHS)("is configured for %s", (path) => {
    const entry = resolved[path];
    expect(Array.isArray(entry)).toBe(true);
    const messages = (entry as unknown[])
      .slice(1)
      .map((option) => (option as { message?: string }).message ?? "");
    expect(messages.filter((m) => RETRY_RULE.test(m))).toHaveLength(1);
  });

  it.each([
    "useQuery({ queryKey, queryFn, retry: 3 });",
    "useQuery({ queryKey, queryFn, retry: true });",
    "useQuery({ queryKey, queryFn, retry: (count) => count < 2 });",
    "useInfiniteQuery({ queryKey, queryFn, retry: shouldRetry });",
    "useCursorPageQuery({ keyOf, load, retry });",
    "new QueryClient({ defaultOptions: { queries: { retry: 1 } } });",
  ])("flags %s", (code) => {
    expect(retryHits(code, hookRule as RuleEntry)).toHaveLength(1);
  });

  it.each([
    "useMutation({ mutationFn, retry: false });",
    "new QueryClient({ defaultOptions: { queries: { retry: false } } });",
    "const Fallback = ({ error, retry }: Props) => <Panel error={error} retry={retry} />;",
    "type Props = { error: Error; retry: () => void };",
  ])("leaves %s alone", (code) => {
    expect(retryHits(code, hookRule as RuleEntry)).toHaveLength(0);
  });
});
