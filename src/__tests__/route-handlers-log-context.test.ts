/**
 * @jest-environment node
 */

import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

/**
 * Every route handler under `src/app/api` runs in a log context, so each line
 * it writes names the session's actor (kit `security-logging`, AC-2; D-03). A
 * handler exported without `withLogContext` writes lines with no actor, and
 * nothing else would notice. This reads each `route.ts` and fails for one.
 *
 * It reads source text, so it asks for one shape: each method is exported as a
 * `const` that is either `withLogContext(...)` itself or a name this file binds
 * to `withLogContext(...)`.
 */

const API_DIR = join(process.cwd(), "src/app/api");
const METHODS = "GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS";

const routeFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : routeFiles(path);
    return name === "route.ts" ? [path] : [];
  });

const files = routeFiles(API_DIR);

/** The source with its comments removed, so a commented-out wrapper does not count. */
const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const METHOD = new RegExp(`^(?:${METHODS})$`);

/**
 * Each exported method and whether it runs in the log context. Fails closed:
 * a method counts as wrapped only as `export const M = withLogContext(...)` or
 * `export const M = name`, where this file binds `name = withLogContext(...)`.
 * Every other way of exporting one (a function, an arrow, `export { }`, a
 * re-export) counts as unwrapped.
 */
const exportsOf = (source: string) => {
  const code = stripComments(source);
  const wrapped = new Set(
    [...code.matchAll(/\bconst (\w+)\s*=\s*withLogContext\(/g)].map(([, name]) => name),
  );
  const asConst = [
    ...code.matchAll(new RegExp(`export\\s+const\\s+(${METHODS})\\s*=\\s*([^;]+)`, "g")),
  ].map(([, method, value]) => {
    const expression = value.trim();
    return {
      method,
      isWrapped:
        expression.startsWith("withLogContext(") ||
        (/^\w+$/.test(expression) && wrapped.has(expression)),
    };
  });
  const otherwise = [
    ...code.matchAll(
      new RegExp(`export\\s+(?:(?:async\\s+)?function\\s*\\*?|let|var)\\s*(${METHODS})\\b`, "g"),
    ),
  ].map(([, method]) => ({ method, isWrapped: false }));
  const listed = [...code.matchAll(/export\s*(?:type\s*)?\{([^}]*)\}/g)].flatMap(([, list]) =>
    list
      .split(",")
      .map(
        (specifier) =>
          specifier
            .trim()
            .split(/\s+as\s+/)
            .pop() ?? "",
      )
      .filter((name) => METHOD.test(name))
      .map((method) => ({ method, isWrapped: false })),
  );
  return [...asConst, ...otherwise, ...listed];
};

describe("route handlers under src/app/api", () => {
  it("are found", () => {
    expect(files.length).toBeGreaterThanOrEqual(6);
  });

  it.each(files.map((file) => [relative(process.cwd(), file), file]))(
    "%s exports every method through withLogContext",
    (_name, file) => {
      const exported = exportsOf(readFileSync(file, "utf8"));
      expect(exported.length).toBeGreaterThan(0);
      expect(exported.filter((entry) => !entry.isWrapped)).toEqual([]);
    },
  );

  // The check above is only as good as its reading of the source: each shape
  // below is a handler that would log without an actor (review, kit
  // security-logging).
  it.each([
    ["an async function", "export async function POST(request: Request) {}"],
    ["a plain function", "export function GET() {}"],
    ["an arrow", "export const DELETE = (request: Request) => new Response();"],
    ["an async function expression", "export const PUT = async function () {};"],
    ["a bound function", "export const POST = other.bind(null);"],
    ["an unwrapped name", "const handler = async () => {};\nexport const GET = handler;"],
    ["an export list", "const del = () => {};\nexport { del as DELETE };"],
    ["a re-export", 'export { PATCH } from "./other";'],
    [
      "a wrapper only in a comment",
      "// const handler = withLogContext(x);\nconst handler = plain;\nexport const POST = handler;",
    ],
  ])("flags %s", (_shape, source) => {
    expect(exportsOf(source).some((entry) => !entry.isWrapped)).toBe(true);
  });

  it.each([
    ["a direct wrap", "export const GET = withLogContext(handle);"],
    [
      "a bound wrap",
      "const handler = withLogContext(proxyHandler, { mintRequestId: true });\nexport const GET = handler;",
    ],
  ])("accepts %s", (_shape, source) => {
    const found = exportsOf(source);
    expect(found).toHaveLength(1);
    expect(found[0].isWrapped).toBe(true);
  });
});
