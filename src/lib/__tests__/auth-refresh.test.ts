/**
 * @jest-environment node
 *
 * The module imports the logger, which no-ops in a browser environment.
 */

import {
  BACKEND_REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_PATH,
  SESSION_COOKIE_NAME,
} from "@/constants/app";
import { runWithLogContext } from "@/lib/log-context";
import type { LogEntry } from "@/lib/logger";
import { logger, setLogSink } from "@/lib/logger";
import { startRedirectingBackend } from "@/src/test-utils/redirecting-backend";

import {
  applyRefreshedSession,
  captureRefreshCookie,
  clearSessionCookies,
  refreshAccessToken,
  resetRefreshCoalescing,
  takeIssuedToken,
} from "../auth-refresh";

// Only the redirect cases point this at a server; every other case mocks fetch.
let mockApiBaseUrl = "http://backend.test/api/v1";
/** Set to make `getApiBaseUrl` throw, as an unset or refused URL does in production (ADR-0068). */
let mockApiBaseUrlError: Error | undefined;
jest.mock("@/lib/env", () => ({
  ...jest.requireActual<Record<string, unknown>>("@/lib/env"),
  getApiBaseUrl: () => {
    if (mockApiBaseUrlError) throw mockApiBaseUrlError;
    return mockApiBaseUrl;
  },
}));

const b64 = (value: object) =>
  Buffer.from(JSON.stringify(value))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const makeToken = (expOffsetSeconds = 900) => {
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ id: "u1", iat: now, exp: now + expOffsetSeconds })}.sig`;
};

/** Minimal Headers stand-in carrying Set-Cookie entries. */
const headersWithSetCookie = (cookies: string[]): Headers => {
  const headers = new Headers();
  // getSetCookie is what the implementation reads; jsdom/node Headers support it.
  Object.defineProperty(headers, "getSetCookie", { value: () => cookies });
  return headers;
};

const okResponse = (token: string, setCookie: string[] = []) =>
  ({
    ok: true,
    status: 200,
    json: async () => ({ status: "success", data: { token } }),
    headers: headersWithSetCookie(setCookie),
  }) as unknown as Response;

const errorResponse = (status: number) =>
  ({
    ok: false,
    status,
    json: async () => ({ status: "fail" }),
    headers: headersWithSetCookie([]),
  }) as unknown as Response;

const REJECTED = { status: "rejected" };
const UNAVAILABLE = { status: "unavailable" };

const REPORTED_ADDRESS = "203.0.113.7";
const FORWARDED_FOR = "x-forwarded-for";
const USER_AGENT = "user-agent";
const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
/** What the callers pass: the browser the refresh is made for. */
const BROWSER = { address: REPORTED_ADDRESS, userAgent: FIREFOX };

describe("captureRefreshCookie", () => {
  it("extracts the refresh token from a Set-Cookie list", () => {
    const headers = headersWithSetCookie([
      `${BACKEND_REFRESH_COOKIE_NAME}=abc123; Path=/api/v1/auth/refresh; HttpOnly; SameSite=Strict`,
    ]);
    expect(captureRefreshCookie(headers)).toBe("abc123");
  });

  it("ignores unrelated cookies", () => {
    expect(captureRefreshCookie(headersWithSetCookie(["other=x; Path=/"]))).toBeNull();
  });

  it("returns null when nothing was set", () => {
    expect(captureRefreshCookie(headersWithSetCookie([]))).toBeNull();
  });

  it("does not match a cookie whose name merely ends with the target", () => {
    expect(
      captureRefreshCookie(headersWithSetCookie([`not_${BACKEND_REFRESH_COOKIE_NAME}=x`])),
    ).toBeNull();
  });
});

describe("refreshAccessToken", () => {
  const originalFetch = global.fetch;

  // Results are remembered per token value so a straggler cannot replay a
  // redemption. Without a reset, a token value reused by the next case would
  // be answered from that memory instead of hitting the mock.
  beforeEach(resetRefreshCoalescing);

  afterEach(() => {
    global.fetch = originalFetch;
    mockApiBaseUrlError = undefined;
    jest.restoreAllMocks();
  });

  it("is unavailable, and makes no request, when the backend URL is refused", async () => {
    mockApiBaseUrlError = new Error("[env] API_URL uses plain http to api.example.com");
    const spy = jest.fn();
    global.fetch = spy as unknown as typeof fetch;
    expect(await refreshAccessToken("tok")).toEqual(UNAVAILABLE);
    expect(spy).not.toHaveBeenCalled();
  });

  it("is rejected without a refresh token, and makes no request", async () => {
    const spy = jest.fn();
    global.fetch = spy as unknown as typeof fetch;
    expect(await refreshAccessToken(undefined)).toEqual(REJECTED);
    expect(await refreshAccessToken(null)).toEqual(REJECTED);
    expect(await refreshAccessToken("")).toEqual(REJECTED);
    expect(spy).not.toHaveBeenCalled();
  });

  it("returns the new token and the rotated refresh cookie", async () => {
    const token = makeToken();
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        okResponse(token, [`${BACKEND_REFRESH_COOKIE_NAME}=rotated; Path=/api/v1/auth/refresh`]),
      ) as unknown as typeof fetch;

    expect(await refreshAccessToken("old")).toEqual({
      status: "refreshed",
      token,
      refreshToken: "rotated",
    });
  });

  it("sends the refresh token as a cookie header", async () => {
    const spy = jest.fn().mockResolvedValue(okResponse(makeToken()));
    global.fetch = spy as unknown as typeof fetch;
    await refreshAccessToken("tok");
    const init = spy.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("cookie")).toBe(`${BACKEND_REFRESH_COOKIE_NAME}=tok`);
  });

  it("sends the browser's address, so the refresh counts against its user (ADR-0050)", async () => {
    const spy = jest.fn().mockResolvedValue(okResponse(makeToken()));
    global.fetch = spy as unknown as typeof fetch;
    await refreshAccessToken("tok", BROWSER);
    const init = spy.mock.calls[0][1] as RequestInit;
    expect(new Headers(init.headers).get(FORWARDED_FOR)).toBe(REPORTED_ADDRESS);
  });

  it("sends no address when the caller has none", async () => {
    const spy = jest.fn().mockResolvedValue(okResponse(makeToken()));
    global.fetch = spy as unknown as typeof fetch;
    await refreshAccessToken("tok");
    const init = spy.mock.calls[0][1] as RequestInit;
    expect(new Headers(init.headers).has(FORWARDED_FOR)).toBe(false);
  });

  // The backend names a session by the User-Agent of its last refresh. Without the browser's, the
  // list on the Account page named this server (#334, ADR-0075).
  it.each([
    ["the browser's", FIREFOX, FIREFOX],
    [
      "the first 512 characters of a longer one, all the backend can store",
      "x".repeat(600),
      "x".repeat(512),
    ],
    ["none when the browser sent none", null, null],
    ["none for an empty one", "", null],
  ])("sends as User-Agent %s", async (_label, userAgent, sent) => {
    const spy = jest.fn().mockResolvedValue(okResponse(makeToken()));
    global.fetch = spy as unknown as typeof fetch;
    await refreshAccessToken("tok", { address: null, userAgent });
    const init = spy.mock.calls[0][1] as RequestInit;
    expect(new Headers(init.headers).get(USER_AGENT)).toBe(sent);
  });

  // A refusal ends the session; a backend that could not answer does not (#220).
  it.each([400, 401, 403])("is rejected when the backend answers %i", async (status) => {
    global.fetch = jest.fn().mockResolvedValue(errorResponse(status)) as unknown as typeof fetch;
    expect(await refreshAccessToken("revoked")).toEqual(REJECTED);
  });

  // The user is no longer in the session's organization, and is told so (#426, ADR-0091).
  describe("the reason of a refusal", () => {
    const refuse = (status: number, body: string) => {
      global.fetch = jest
        .fn()
        .mockResolvedValue(new Response(body, { status })) as unknown as typeof fetch;
    };
    const ENDED = JSON.stringify({
      status: "fail",
      message: "Unauthorized: Organization membership inactive",
    });

    it("is that the membership ended when the backend says so", async () => {
      refuse(401, ENDED);
      const logged = jest.spyOn(logger, "info");
      expect(await refreshAccessToken("removed")).toEqual({
        ...REJECTED,
        reason: "membership_ended",
      });
      expect(logged).toHaveBeenCalledWith("auth.refresh.rejected", {
        status: 401,
        reason: "membership_ended",
      });
    });

    it.each([
      ["another reason", 401, JSON.stringify({ message: "Unauthorized: Invalid refresh token" })],
      ["another status", 400, ENDED],
      ["no JSON", 401, "<html>Organization membership inactive</html>"],
      ["JSON that is no object", 401, '"Organization membership inactive"'],
      ["no body", 401, ""],
      ["more than is read", 401, `${ENDED}${" ".repeat(70_000)}`],
    ])("is not given for %s", async (_label, status, body) => {
      refuse(status, body);
      expect(await refreshAccessToken("refused")).toEqual(REJECTED);
    });
  });

  it.each([429, 500, 502, 503])("is unavailable when the backend answers %i", async (status) => {
    global.fetch = jest.fn().mockResolvedValue(errorResponse(status)) as unknown as typeof fetch;
    expect(await refreshAccessToken("tok")).toEqual(UNAVAILABLE);
  });

  // S-23 (#269): the request carries the refresh token, so a redirect is never
  // followed. The backend never took the token, so the session is kept (ADR-0054).
  it("does not follow a redirect, and is unavailable", async () => {
    const backend = await startRedirectingBackend();
    mockApiBaseUrl = backend.apiBaseUrl;
    const logged = jest.spyOn(logger, "error");
    try {
      expect(await refreshAccessToken("tok")).toEqual(UNAVAILABLE);
      expect(backend.requests).toEqual(["/api/v1/auth/refresh"]);
      expect(backend.requests).not.toContain(backend.location);
      // The operator's only signal, forwarded to Sentry; the Location stays out of it.
      expect(logged).toHaveBeenCalledWith("auth.refresh.redirected", { status: 307 });
      expect(JSON.stringify(logged.mock.calls)).not.toContain(backend.location);
    } finally {
      mockApiBaseUrl = "http://backend.test/api/v1";
      await backend.close();
    }
  });

  // D-04: the refresh is a separate call to the backend, so it carries the
  // calling request's id, and its own lines carry that request's actor.
  it("sends the calling request's id, and logs under that request's context", async () => {
    const spy = jest.fn().mockResolvedValue(errorResponse(401));
    global.fetch = spy as unknown as typeof fetch;
    const entries: LogEntry[] = [];
    setLogSink((entry) => entries.push(entry));
    try {
      await runWithLogContext({ actor: "a1", requestId: "r1" }, () => refreshAccessToken("tok"));
    } finally {
      setLogSink(null);
    }

    const init = spy.mock.calls[0][1] as RequestInit;
    expect(new Headers(init.headers).get("x-request-id")).toBe("r1");
    expect(entries).toEqual([
      expect.objectContaining({ msg: "auth.refresh.rejected", actor: "a1", requestId: "r1" }),
    ]);
  });

  it("sends no request id outside a request", async () => {
    const spy = jest.fn().mockResolvedValue(errorResponse(401));
    global.fetch = spy as unknown as typeof fetch;
    await refreshAccessToken("tok");
    expect(new Headers((spy.mock.calls[0][1] as RequestInit).headers).has("x-request-id")).toBe(
      false,
    );
  });

  it("asks fetch not to follow redirects", async () => {
    const spy = jest.fn().mockResolvedValue(okResponse(makeToken()));
    global.fetch = spy as unknown as typeof fetch;
    await refreshAccessToken("tok");
    expect((spy.mock.calls[0][1] as RequestInit).redirect).toBe("manual");
  });

  it("is unavailable when the backend is unreachable", async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValue(new Error("ECONNREFUSED")) as unknown as typeof fetch;
    expect(await refreshAccessToken("tok")).toEqual(UNAVAILABLE);
  });

  it("is rejected when the response carries no usable token", async () => {
    for (const data of [{}, { token: 42 }, { token: "not-a-jwt" }]) {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ status: "success", data }),
        headers: headersWithSetCookie([]),
      }) as unknown as typeof fetch;
      // The backend answered 2xx, so it has rotated the token: the old one is spent.
      expect(await refreshAccessToken("tok")).toEqual(REJECTED);
    }
  });

  it("reads the token from the response envelope, not the top level", async () => {
    // The backend wraps everything in {status, message, data}. Reading the top
    // level is the bug this flow already hit once in the login route.
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "success", token: makeToken() }),
      headers: headersWithSetCookie([]),
    }) as unknown as typeof fetch;
    expect(await refreshAccessToken("tok")).toEqual(REJECTED);
  });
});

describe("applyRefreshedSession", () => {
  const makeWriter = () => {
    const calls: Array<{ name: string; value: string; options: Record<string, unknown> }> = [];
    return {
      calls,
      set: (name: string, value: string, options: Record<string, unknown>) => {
        calls.push({ name, value, options });
      },
    };
  };

  it("writes the new access token", () => {
    const writer = makeWriter();
    applyRefreshedSession(writer, { status: "refreshed", token: "new-token", refreshToken: null });
    const session = writer.calls.find((c) => c.name === SESSION_COOKIE_NAME);
    expect(session?.value).toBe("new-token");
    expect(session?.options).toMatchObject({ httpOnly: true, secure: true, path: "/" });
  });

  it("writes the rotated refresh cookie scoped to this origin, not the backend's path", () => {
    const writer = makeWriter();
    applyRefreshedSession(writer, { status: "refreshed", token: "t", refreshToken: "r" });
    const refresh = writer.calls.find((c) => c.name === REFRESH_COOKIE_NAME);
    // Scoped to /api because the proxy at /api/proxy is what redeems it; a
    // cookie scoped to /api/auth is never sent there.
    expect(refresh?.options).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: REFRESH_COOKIE_PATH,
    });
    expect(REFRESH_COOKIE_PATH).toBe("/api");
  });

  it("leaves the existing refresh cookie alone when none was rotated", () => {
    const writer = makeWriter();
    applyRefreshedSession(writer, { status: "refreshed", token: "t", refreshToken: null });
    expect(writer.calls.some((c) => c.name === REFRESH_COOKIE_NAME)).toBe(false);
  });
});

describe("refreshAccessToken coalescing", () => {
  const originalFetch = global.fetch;

  beforeEach(resetRefreshCoalescing);
  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  /**
   * The backend revokes the whole token family when an already-redeemed refresh
   * token is presented again. A page that fires several queries at once hits
   * exactly that: they all 401 together on the same expired access token, and
   * every redemption after the first reads as replay. One round trip per token
   * is the thing being asserted — not a saved request, a session that survives.
   */
  it("redeems a token once when several callers arrive together", async () => {
    const token = makeToken();
    const spy = jest.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(
            () => resolve(okResponse(token, [`${BACKEND_REFRESH_COOKIE_NAME}=rotated`])),
            0,
          );
        }),
    );
    global.fetch = spy as unknown as typeof fetch;

    const results = await Promise.all([
      refreshAccessToken("shared"),
      refreshAccessToken("shared"),
      refreshAccessToken("shared"),
    ]);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(results).toEqual([
      { status: "refreshed", token, refreshToken: "rotated" },
      { status: "refreshed", token, refreshToken: "rotated" },
      { status: "refreshed", token, refreshToken: "rotated" },
    ]);
  });

  it("names the browser of the caller that started a shared redemption", async () => {
    // Callers sharing a refresh token share a session, so the first caller's
    // browser is theirs too. The joiner's own is not sent.
    const spy = jest.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve(okResponse(makeToken())), 0);
        }),
    );
    global.fetch = spy as unknown as typeof fetch;

    await Promise.all([
      refreshAccessToken("shared", BROWSER),
      refreshAccessToken("shared", { address: "198.51.100.9", userAgent: "curl/8.7.1" }),
    ]);

    expect(spy).toHaveBeenCalledTimes(1);
    const init = spy.mock.calls[0][1] as RequestInit;
    expect(new Headers(init.headers).get(FORWARDED_FOR)).toBe(REPORTED_ADDRESS);
    expect(new Headers(init.headers).get(USER_AGENT)).toBe(FIREFOX);
  });

  it("replays the result for a caller still holding the superseded token", async () => {
    // A request that left the browser before the rotated cookie came back still
    // carries the old value. Redeeming it again is the replay the backend
    // punishes, so the recorded answer is returned instead.
    const token = makeToken();
    const spy = jest
      .fn()
      .mockResolvedValue(
        okResponse(token, [`${BACKEND_REFRESH_COOKIE_NAME}=rotated`]),
      ) as unknown as typeof fetch;
    global.fetch = spy;

    const first = await refreshAccessToken("stale");
    const straggler = await refreshAccessToken("stale");

    expect(spy).toHaveBeenCalledTimes(1);
    expect(straggler).toEqual(first);
  });

  it("remembers a rejection too, so a burst cannot hammer the backend", async () => {
    const spy = jest.fn().mockResolvedValue(errorResponse(401)) as unknown as typeof fetch;
    global.fetch = spy;

    expect(await refreshAccessToken("revoked")).toEqual(REJECTED);
    expect(await refreshAccessToken("revoked")).toEqual(REJECTED);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("forgets an unavailable backend within seconds, so a retry reaches it once it is back", async () => {
    jest.useFakeTimers();
    try {
      const spy = jest
        .fn()
        .mockRejectedValueOnce(new Error("ECONNREFUSED"))
        .mockResolvedValueOnce(okResponse(makeToken())) as unknown as typeof fetch;
      global.fetch = spy;

      expect(await refreshAccessToken("back")).toEqual(UNAVAILABLE);
      jest.setSystemTime(Date.now() + 6_000);
      expect((await refreshAccessToken("back")).status).toBe("refreshed");
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it("gives up on a backend that does not answer", async () => {
    const spy = jest.fn().mockResolvedValue(okResponse(makeToken()));
    global.fetch = spy as unknown as typeof fetch;
    await refreshAccessToken("tok");
    expect((spy.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });

  it("remembers an unavailable backend, so a restart is not hammered either", async () => {
    // Also what keeps a token from being presented twice when a lost response
    // hid a rotation that did happen: the second caller gets the recorded answer.
    const spy = jest.fn().mockRejectedValue(new Error("ECONNREFUSED")) as unknown as typeof fetch;
    global.fetch = spy;

    expect(await refreshAccessToken("down")).toEqual(UNAVAILABLE);
    expect(await refreshAccessToken("down")).toEqual(UNAVAILABLE);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("keeps distinct tokens apart", async () => {
    const token = makeToken();
    const spy = jest.fn().mockResolvedValue(okResponse(token)) as unknown as typeof fetch;
    global.fetch = spy;

    await Promise.all([refreshAccessToken("one"), refreshAccessToken("two")]);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("starts a fresh redemption once the grace window has passed", async () => {
    jest.useFakeTimers();
    try {
      const token = makeToken();
      const spy = jest.fn().mockResolvedValue(okResponse(token)) as unknown as typeof fetch;
      global.fetch = spy;

      await refreshAccessToken("aging");
      jest.setSystemTime(Date.now() + 31_000);
      await refreshAccessToken("aging");

      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("clearSessionCookies", () => {
  const makeWriter = () => {
    const calls: Array<{ name: string; value: string; options: Record<string, unknown> }> = [];
    return {
      calls,
      set: (name: string, value: string, options: Record<string, unknown>) => {
        calls.push({ name, value, options });
      },
    };
  };

  it("clears both cookies, not just the access token", () => {
    // A surviving refresh cookie mints a new access token, so clearing one of
    // the pair does not end a session.
    const writer = makeWriter();
    clearSessionCookies(writer);
    expect(writer.calls.map((c) => c.name).sort()).toEqual(
      [REFRESH_COOKIE_NAME, SESSION_COOKIE_NAME].sort(),
    );
    expect(writer.calls.every((c) => c.value === "")).toBe(true);
    expect(writer.calls.every((c) => c.options.maxAge === 0)).toBe(true);
  });

  it("repeats the attributes each cookie was set with", () => {
    // A clear that omits an attribute the setter used does not match the stored
    // cookie, so the browser keeps it and the session stays live.
    const writer = makeWriter();
    clearSessionCookies(writer);

    const session = writer.calls.find((c) => c.name === SESSION_COOKIE_NAME);
    expect(session?.options).toMatchObject({ httpOnly: true, secure: true, path: "/" });

    const refresh = writer.calls.find((c) => c.name === REFRESH_COOKIE_NAME);
    expect(refresh?.options).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: REFRESH_COOKIE_PATH,
    });
  });
});

describe("takeIssuedToken", () => {
  const body = (data: unknown) => JSON.stringify({ status: "success", message: "ok", data });

  it("returns the token and the body without it", () => {
    const token = makeToken();
    const taken = takeIssuedToken(body({ token, user: { id: "u1" } }));

    expect(taken?.token).toBe(token);
    expect(JSON.parse(taken?.body ?? "")).toEqual({
      status: "success",
      message: "ok",
      data: { user: { id: "u1" } },
    });
    expect(taken?.body).not.toContain(token);
  });

  it("leaves an empty data object when the token was all it held", () => {
    expect(JSON.parse(takeIssuedToken(body({ token: makeToken() }))?.body ?? "")).toEqual({
      status: "success",
      message: "ok",
      data: {},
    });
  });

  it.each([
    ["a body that is not JSON", "<html>"],
    ["JSON that is not an object", "42"],
    ["null", "null"],
    ["no data", JSON.stringify({ status: "success" })],
    ["data that is an array", body([{ token: makeToken() }])],
    ["no token", body({ user: {} })],
    ["a token that is not a string", body({ token: 7 })],
    ["a token that is not a JWT", body({ token: "opaque" })],
    ["an expired token", body({ token: makeToken(-60) })],
    ["a token only at the top level", JSON.stringify({ token: makeToken(), data: {} })],
  ])("returns null for %s", (_label, raw) => {
    expect(takeIssuedToken(raw)).toBeNull();
  });

  // The contract puts the token in `data.token` and nowhere else. A second copy
  // would be forwarded to the browser, so the whole response is refused.
  it.each([
    ["at the top level", (token: string) => ({ token, data: { token } })],
    ["under another key in data", (token: string) => ({ data: { token, accessToken: token } })],
    ["nested deeper", (token: string) => ({ data: { token, user: { session: { jwt: token } } } })],
    ["inside a message", (token: string) => ({ message: `issued ${token}`, data: { token } })],
  ])("returns null when the same token is repeated %s", (_label, build) => {
    expect(takeIssuedToken(JSON.stringify(build(makeToken())))).toBeNull();
  });
});
