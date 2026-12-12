/**
 * @jest-environment node
 */

import { createHash, createHmac } from "crypto";
import { NextRequest } from "next/server";

import { SESSION_COOKIE_NAME } from "@/constants/app";
import {
  actorFor,
  actorForCookieHeader,
  clearActor,
  currentRequestId,
  readCookie,
  reportLogActorKey,
  runWithLogContext,
  setActor,
  withLogContext,
} from "@/lib/log-context";
import type { LogEntry } from "@/lib/logger";
import { logger, setLogSink } from "@/lib/logger";

const KEY = "k".repeat(32);
let mockKey: string | undefined = KEY;
jest.mock("@/lib/env", () => ({
  ...jest.requireActual<Record<string, unknown>>("@/lib/env"),
  getLogActorKey: () => mockKey,
}));

const USER_ID = "3f9c2a1e-7b4d-4c8a-9e21-5d6f7a8b9c0d";
const OTHER_ID = "9b1d4c2e-1a2b-4c3d-8e4f-0a1b2c3d4e5f";
const EMAIL = "someone@example.test";
const ACTOR = "actor";
const REQUEST_ID = "requestId";
const PROBE = "probe";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** An unsigned token built at runtime, so no token literal sits in this file. */
const tokenFor = (claims: Record<string, unknown>) => {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url").replace(/=+$/, "");
  return `${encode({ alg: "none" })}.${encode(claims)}.sig`;
};

const expectedActor = (id: string, key = KEY) =>
  createHmac("sha256", key).update(id).digest("hex").slice(0, 16);

let entries: LogEntry[];

beforeEach(() => {
  mockKey = KEY;
  entries = [];
  setLogSink((entry) => entries.push(entry));
});

afterEach(() => setLogSink(null));

describe("actorFor", () => {
  it("is the keyed HMAC of the id claim, as 16 hex characters", () => {
    const actor = actorFor(tokenFor({ id: USER_ID, email: EMAIL }));
    expect(actor).toBe(expectedActor(USER_ID));
    expect(actor).toMatch(/^[0-9a-f]{16}$/);
  });

  // D-03: the ids are readable by any member of the organization, so a plain
  // hash of one would identify the user to anyone who can also read the logs.
  it("is not the unkeyed hash of the id, nor holds the id or the email", () => {
    const actor = actorFor(tokenFor({ id: USER_ID, email: EMAIL }));
    expect(actor).not.toBe(createHash("sha256").update(USER_ID).digest("hex").slice(0, 16));
    expect(actor).not.toContain(USER_ID.slice(0, 8));
    expect(actor).not.toContain("someone");
  });

  it("changes with the key, so a rotated key cannot be joined to the old one", () => {
    const token = tokenFor({ id: USER_ID });
    const before = actorFor(token);
    mockKey = "z".repeat(32);
    expect(actorFor(token)).not.toBe(before);
  });

  it("differs between users", () => {
    expect(actorFor(tokenFor({ id: USER_ID }))).not.toBe(actorFor(tokenFor({ id: OTHER_ID })));
  });

  it.each([
    ["no token", undefined],
    ["an empty token", ""],
    ["a token that is not a JWT", "not-a-token"],
    ["a token with no id", tokenFor({ email: EMAIL })],
    ["a token with an empty id", tokenFor({ id: "" })],
    ["a token with a numeric id", tokenFor({ id: 42 })],
  ])("is undefined for %s", (_case, token) => {
    expect(actorFor(token)).toBeUndefined();
  });

  it("is undefined without a key", () => {
    mockKey = undefined;
    expect(actorFor(tokenFor({ id: USER_ID }))).toBeUndefined();
  });
});

describe("readCookie", () => {
  it("finds one cookie among several, by its exact name", () => {
    const header = `other=1; x${SESSION_COOKIE_NAME}=wrong; ${SESSION_COOKIE_NAME}=right; z=2`;
    expect(readCookie(header, SESSION_COOKIE_NAME)).toBe("right");
  });

  it("is null without a header or without the cookie", () => {
    expect(readCookie(null, SESSION_COOKIE_NAME)).toBeNull();
    expect(readCookie("other=1", SESSION_COOKIE_NAME)).toBeNull();
  });

  it("feeds actorForCookieHeader", () => {
    const header = `${SESSION_COOKIE_NAME}=${tokenFor({ id: USER_ID })}`;
    expect(actorForCookieHeader(header)).toBe(expectedActor(USER_ID));
    expect(actorForCookieHeader(undefined)).toBeUndefined();
  });
});

// Review finding, kit security-logging: the actor must be computed from the
// token the proxy forwards, which is the one Next's own parser picks. Each
// header below would make a naive parser disagree with it.
describe("readCookie agrees with Next's request.cookies", () => {
  const forged = tokenFor({ id: OTHER_ID });
  const real = tokenFor({ id: USER_ID });
  const NAME = SESSION_COOKIE_NAME;
  const encodedFirst = `%${real.charCodeAt(0).toString(16)}${real.slice(1)}`;

  it.each([
    ["a forged duplicate before the real one", `${NAME}=${forged}; ${NAME}=${real}`],
    ["a real one before an undecodable duplicate", `${NAME}=${real}; ${NAME}=%E0%A4%A`],
    ["one percent-encoded character", `${NAME}=${encodedFirst}`],
    ["a quoted value", `${NAME}="${real}"`],
    ["no space after the semicolon", `a=1;${NAME}=${real}`],
    ["several spaces after the semicolon", `a=1;   ${NAME}=${real}`],
    ["a name that only ends with ours", `x${NAME}=${forged}; ${NAME}=${real}`],
    ["the name with no value", `${NAME}`],
    ["an empty value", `${NAME}=`],
    ["no such cookie", "a=1; b=2"],
  ])("on %s", (_case, header) => {
    const next = new NextRequest("http://app.test/", { headers: { cookie: header } });
    expect(readCookie(header, NAME)).toBe(next.cookies.get(NAME)?.value ?? null);
  });

  it("names the user whose token is forwarded, not a forged duplicate's", () => {
    expect(actorForCookieHeader(`${NAME}=${forged}; ${NAME}=${real}`)).toBe(expectedActor(USER_ID));
  });

  it("still names the user when one character of the token is percent-encoded", () => {
    expect(actorForCookieHeader(`${NAME}=${encodedFirst}`)).toBe(expectedActor(USER_ID));
  });
});

describe("a line logged in a context", () => {
  it("carries the context's actor and request id", () => {
    runWithLogContext({ actor: "a1", requestId: "r1" }, () => logger.info(PROBE));
    expect(entries[0]).toMatchObject({ msg: PROBE, actor: "a1", requestId: "r1" });
  });

  it("carries neither field outside a context, not even as null", () => {
    logger.info(PROBE);
    expect(entries[0]).not.toHaveProperty(ACTOR);
    expect(entries[0]).not.toHaveProperty(REQUEST_ID);
  });

  it("carries no actor when the context has none", () => {
    runWithLogContext({ requestId: "r1" }, () => logger.info(PROBE));
    expect(entries[0]).not.toHaveProperty(ACTOR);
  });

  // A call that passes on fields a browser sent must not be able to name
  // someone else as the actor, or choose the request id.
  it("cannot have its actor or request id overwritten by the call's own fields", () => {
    runWithLogContext({ actor: "a1", requestId: "r1" }, () =>
      logger.warn(PROBE, { actor: "forged", requestId: "forged" }),
    );
    expect(entries[0]).toMatchObject({ actor: "a1", requestId: "r1" });
  });

  it("drops a call's own actor even outside a context", () => {
    logger.warn(PROBE, { actor: "forged" });
    expect(entries[0]).not.toHaveProperty(ACTOR);
  });

  // client.error passes the id the browser reports for a failed call; the
  // telemetry routes mint none, so it stands there.
  it("keeps a call's own request id when the context has none", () => {
    runWithLogContext({ actor: "a1" }, () => logger.error(PROBE, { requestId: "reported" }));
    expect(entries[0]).toMatchObject({ actor: "a1", requestId: "reported" });
  });

  it("follows awaited work, and two interleaved contexts never mix", async () => {
    const pause = () => new Promise((resolve) => setTimeout(resolve, 5));
    const work = (actor: string) =>
      runWithLogContext({ actor, requestId: `${actor}-req` }, async () => {
        await pause();
        logger.info("first", { mine: actor });
        await pause();
        logger.info("second", { mine: actor });
      });

    await Promise.all([work("a"), work("b")]);

    expect(entries).toHaveLength(4);
    for (const entry of entries) {
      expect(entry.actor).toBe(entry.mine);
      expect(entry.requestId).toBe(`${String(entry.mine)}-req`);
    }
  });
});

describe("withLogContext", () => {
  const signedIn = () =>
    new Request("http://app.test/api/x", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${tokenFor({ id: USER_ID })}` },
    });

  it("runs the handler with the actor from the session cookie", async () => {
    const handler = withLogContext(async (_request: Request) => {
      await Promise.resolve();
      logger.info(PROBE);
      return currentRequestId();
    });

    expect(await handler(signedIn())).toBeUndefined();
    expect(entries[0]).toMatchObject({ actor: expectedActor(USER_ID) });
    expect(entries[0]).not.toHaveProperty(REQUEST_ID);
  });

  it("mints a fresh UUID per request when asked to", async () => {
    const handler = withLogContext((_request: Request) => currentRequestId(), {
      mintRequestId: true,
    });

    const first = await handler(signedIn());
    const second = await handler(signedIn());
    expect(first).toMatch(UUID_PATTERN);
    expect(second).toMatch(UUID_PATTERN);
    expect(first).not.toBe(second);
  });

  it("carries no actor for a request without a session cookie", () => {
    const handler = withLogContext((_request: Request) => logger.info(PROBE));
    handler(new Request("http://app.test/api/x"));
    expect(entries[0]).not.toHaveProperty(ACTOR);
  });

  it("takes no actor when told not to, whatever cookie arrives", () => {
    const handler = withLogContext((_request: Request) => logger.info(PROBE), { actor: false });
    handler(signedIn());
    expect(entries[0]).not.toHaveProperty(ACTOR);
  });

  it("passes the handler's other arguments through", async () => {
    const handler = withLogContext((_request: Request, context: { id: number }) => context.id);
    expect(await handler(signedIn(), { id: 7 })).toBe(7);
  });
});

describe("setActor", () => {
  it("switches the context to the session a request issued", () => {
    runWithLogContext({ actor: expectedActor(OTHER_ID) }, () => {
      setActor(tokenFor({ id: USER_ID }));
      logger.info(PROBE);
    });
    expect(entries[0]).toMatchObject({ actor: expectedActor(USER_ID) });
  });

  it("clears the actor rather than keep the old one when the token names no one", () => {
    runWithLogContext({ actor: expectedActor(OTHER_ID) }, () => {
      setActor("not-a-token");
      logger.info(PROBE);
    });
    expect(entries[0]).not.toHaveProperty(ACTOR);
  });

  it("does nothing outside a context", () => {
    setActor(tokenFor({ id: USER_ID }));
    logger.info(PROBE);
    expect(entries[0]).not.toHaveProperty(ACTOR);
  });
});

describe("clearActor", () => {
  it("drops the actor for the rest of the request and keeps the request id", () => {
    runWithLogContext({ actor: "a1", requestId: "r1" }, () => {
      clearActor();
      logger.info(PROBE);
    });
    expect(entries[0]).not.toHaveProperty(ACTOR);
    expect(entries[0]).toMatchObject({ requestId: "r1" });
  });
});

describe("reportLogActorKey", () => {
  it("warns once, at startup, when there is no key", () => {
    mockKey = undefined;
    reportLogActorKey();
    expect(entries).toEqual([
      expect.objectContaining({ level: "warn", msg: "logging.actor_key_missing", minLength: 32 }),
    ]);
  });

  it("says nothing when there is a key", () => {
    reportLogActorKey();
    expect(entries).toEqual([]);
  });
});
