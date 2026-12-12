/**
 * @jest-environment node
 */

import { createHmac } from "crypto";

import { SESSION_COOKIE_NAME } from "@/constants/app";
import type { LogEntry } from "@/lib/logger";
import { setLogSink } from "@/lib/logger";

import { reportRequestError } from "../server";

const KEY = "k".repeat(32);
let mockKey: string | undefined = KEY;
jest.mock("@/lib/env", () => ({
  ...jest.requireActual<Record<string, unknown>>("@/lib/env"),
  getLogActorKey: () => mockKey,
}));

const USER_ID = "3f9c2a1e-7b4d-4c8a-9e21-5d6f7a8b9c0d";

const tokenFor = (claims: Record<string, unknown>) => {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url").replace(/=+$/, "");
  return `${encode({ alg: "none" })}.${encode(claims)}.sig`;
};

const ACTOR = createHmac("sha256", KEY).update(USER_ID).digest("hex").slice(0, 16);

type ErrorRequest = Parameters<typeof reportRequestError>[1];
type ErrorContext = Parameters<typeof reportRequestError>[2];

const context = { routerKind: "App Router", routePath: "/dashboard", routeType: "render" };

let entries: LogEntry[];

const report = async (headers: ErrorRequest["headers"]) => {
  await reportRequestError(
    new Error("render failed"),
    { path: "/dashboard?token=secret", method: "GET", headers },
    context as unknown as ErrorContext,
  );
  return entries[0];
};

beforeEach(() => {
  mockKey = KEY;
  entries = [];
  setLogSink((entry) => entries.push(entry));
});

afterEach(() => setLogSink(null));

describe("reportRequestError", () => {
  // A page render runs in no log context, so the actor is read from the
  // request's own cookie header (kit security-logging, D-03).
  it("names the session's actor, read from the cookie header", async () => {
    const entry = await report({
      cookie: `a=1; ${SESSION_COOKIE_NAME}=${tokenFor({ id: USER_ID })}`,
    });
    expect(entry).toMatchObject({ level: "error", msg: "server.request_error", actor: ACTOR });
  });

  it("reads a cookie header Node handed over as a list", async () => {
    const entry = await report({
      cookie: ["a=1", `${SESSION_COOKIE_NAME}=${tokenFor({ id: USER_ID })}`],
    });
    expect(entry.actor).toBe(ACTOR);
  });

  it("carries no actor without a session cookie, or without a key", async () => {
    expect(await report({})).not.toHaveProperty("actor");
    mockKey = undefined;
    entries = [];
    expect(
      await report({ cookie: `${SESSION_COOKIE_NAME}=${tokenFor({ id: USER_ID })}` }),
    ).not.toHaveProperty("actor");
  });

  it("logs no header and no query string", async () => {
    const entry = await report({
      cookie: `${SESSION_COOKIE_NAME}=${tokenFor({ id: USER_ID })}`,
      authorization: "Bearer abc",
    });
    expect(entry.path).toBe("/dashboard");
    const text = JSON.stringify(entry);
    expect(text).not.toContain(USER_ID);
    expect(text).not.toContain("Bearer");
    expect(text).not.toContain("secret");
  });
});
