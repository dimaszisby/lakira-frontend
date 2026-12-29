/**
 * @jest-environment node
 */

import { createHmac } from "crypto";
import { NextRequest } from "next/server";

import {
  BACKEND_REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from "@/constants/app";
import { refreshAccessToken } from "@/lib/auth-refresh";
import { resolveAppOrigin } from "@/lib/env";
import { MAX_ERROR_BODY_BYTES } from "@/lib/proxy-error-body";

import { GET, OPTIONS, POST } from "../route";

/** The log actor's key; `undefined` keeps every line actor-free unless a case sets it. */
let mockLogActorKey: string | undefined;
const BACKEND_BASE_URL = "http://backend.test/api/v1";
/** What `getApiBaseUrl` does; a case replaces it to make it throw, as a refused URL does. */
let mockApiBaseUrl: () => string = () => BACKEND_BASE_URL;
jest.mock("@/lib/env", () => ({
  ...jest.requireActual<Record<string, unknown>>("@/lib/env"),
  getApiBaseUrl: () => mockApiBaseUrl(),
  resolveAppOrigin: jest.fn(() => "https://app.test"),
  getLogActorKey: () => mockLogActorKey,
}));
jest.mock("@/lib/auth-refresh", () => ({
  ...jest.requireActual("@/lib/auth-refresh"),
  refreshAccessToken: jest.fn(),
}));

const mockRefresh = refreshAccessToken as jest.MockedFunction<typeof refreshAccessToken>;
const mockAppOrigin = resolveAppOrigin as jest.MockedFunction<typeof resolveAppOrigin>;

const LOGIN_PATH = "auth/login";
const METRICS_URL = "http://localhost:3000/api/proxy/metrics";
const SWITCH_PATH = "auth/switch-org";
const SWITCH_SEGMENTS = ["auth", "switch-org"];
const FETCH_FAILED = "fetch failed";
const REQUEST_ID_HEADER = "x-request-id";
const CONTENT_LENGTH = "content-length";
const JSON_UTF8 = "application/json; charset=utf-8";
const PROFILE_PATH = "auth/profile";
const CONTENT_TYPE = "content-type";
const CACHE_CONTROL = "cache-control";
const FORWARDED_PROTO = "x-forwarded-proto";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const context = (...segments: string[]) => ({ params: Promise.resolve({ path: segments }) });

const request = (path: string, cookies: Record<string, string> = {}, method = "GET") => {
  const req = new NextRequest(new URL(`http://localhost:3000/api/proxy/${path}`), { method });
  Object.entries(cookies).forEach(([name, value]) => req.cookies.set(name, value));
  return req;
};

/** A backend response, with a `getSetCookie` the implementation can read. */
const upstream = (status: number, setCookie: string[] = []) => {
  const headers = new Headers();
  Object.defineProperty(headers, "getSetCookie", { value: () => setCookie });
  return { status, body: null, headers } as unknown as Response;
};

/** An unsigned JWT that expires in an hour, built at runtime so no token literal sits in this file. */
const usableToken = (claims: Record<string, unknown> = {}) => {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64").replace(/=+$/, "");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${encode({ alg: "none" })}.${encode({ exp, ...claims })}.sig`;
};

/** A backend JSON response, as `/auth/login` and its siblings send. */
const upstreamJson = (status: number, body: unknown, setCookie: string[] = []) => {
  const headers = new Headers({ "content-type": "application/json" });
  Object.defineProperty(headers, "getSetCookie", { value: () => setCookie });
  return {
    status,
    headers,
    body: null,
    text: () => Promise.resolve(JSON.stringify(body)),
  } as unknown as Response;
};

const USER = { id: "user-1", email: "a@example.test" };

const REJECTED = { status: "rejected" } as const;
const UNAVAILABLE = { status: "unavailable" } as const;
const refreshed = (token: string, refreshToken: string | null) =>
  ({ status: "refreshed", token, refreshToken }) as const;

const setCookies = (response: Response) =>
  Object.fromEntries(
    response.headers.getSetCookie().map((cookie) => [cookie.split("=")[0], cookie]),
  );

const originalFetch = global.fetch;

beforeEach(() => {
  mockApiBaseUrl = () => BACKEND_BASE_URL;
  mockRefresh.mockReset();
  mockRefresh.mockResolvedValue(REJECTED);
});

afterEach(() => {
  global.fetch = originalFetch;
});

describe("the refresh cookie the backend issues on login", () => {
  /**
   * Login runs `POST /api/proxy/auth/login` from the browser, so the proxy is
   * the only place the backend's refresh cookie passes through. It used to be
   * deleted with the rest of the Set-Cookie header, which is why no session
   * ever outlived its 15-minute access token: the refresh cookie never existed
   * on this origin, so the proxy's own 401 retry had nothing to redeem.
   */
  it("is re-issued against this origin rather than dropped", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        upstreamJson(200, { status: "success", data: { token: usableToken(), user: USER } }, [
          `${BACKEND_REFRESH_COOKIE_NAME}=from-backend; Path=/api/v1/auth/refresh; HttpOnly; SameSite=Strict`,
        ]),
      ) as unknown as typeof fetch;

    const response = await POST(request(LOGIN_PATH, {}, "POST"), context("auth", "login"));

    const cookie = setCookies(response)[REFRESH_COOKIE_NAME];
    expect(cookie).toContain(`${REFRESH_COOKIE_NAME}=from-backend`);
    // Re-scoped: the backend's own path does not exist on this origin, so a
    // verbatim cookie would never be sent back.
    expect(cookie).toContain("Path=/api");
    expect(cookie).toContain("HttpOnly");
  });

  /**
   * A password change ends every other session and continues this one on a new
   * refresh cookie sent with the 200 (#262). The old one is already revoked, so
   * a dropped cookie would sign the user out when the access token expires,
   * which no stack spec can see inside its 15 minutes.
   */
  it("is re-issued from a password change, which issues no access token", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        upstreamJson(200, { status: "success", data: { message: "Password changed" } }, [
          `${BACKEND_REFRESH_COOKIE_NAME}=after-change; Path=/api/v1/auth/refresh; HttpOnly; SameSite=Strict`,
        ]),
      ) as unknown as typeof fetch;

    const response = await POST(
      request("auth/change-password", { [SESSION_COOKIE_NAME]: usableToken() }, "POST"),
      context("auth", "change-password"),
    );

    expect(response.status).toBe(200);
    const cookie = setCookies(response)[REFRESH_COOKIE_NAME];
    expect(cookie).toContain(`${REFRESH_COOKIE_NAME}=after-change`);
    expect(cookie).toContain("Path=/api");
    // The access token stays as it was: this response carries none to replace it with.
    expect(setCookies(response)[SESSION_COOKIE_NAME]).toBeUndefined();
  });

  it("does not leak the backend's own Set-Cookie header through", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        upstreamJson(200, { status: "success", data: { token: usableToken(), user: USER } }, [
          `${BACKEND_REFRESH_COOKIE_NAME}=x; Path=/api/v1/auth/refresh`,
        ]),
      ) as unknown as typeof fetch;

    const response = await POST(request(LOGIN_PATH, {}, "POST"), context("auth", "login"));

    expect(response.headers.getSetCookie().every((c) => !c.includes("/api/v1/auth/refresh"))).toBe(
      true,
    );
  });

  it("is left alone when the backend issues none", async () => {
    global.fetch = jest.fn().mockResolvedValue(upstream(200)) as unknown as typeof fetch;

    const response = await GET(
      request("metrics", { [SESSION_COOKIE_NAME]: "t" }),
      context("metrics"),
    );

    expect(setCookies(response)[REFRESH_COOKIE_NAME]).toBeUndefined();
  });
});

describe("a 401 refresh cannot rescue", () => {
  /**
   * The trap this closes: a token the backend rejects used to survive every
   * request, so the app 401'd forever while `/login` redirected back to the
   * dashboard on the strength of the cookie still being there.
   */
  it("clears both cookies", async () => {
    global.fetch = jest.fn().mockResolvedValue(upstream(401)) as unknown as typeof fetch;

    const response = await GET(
      request("metrics", { [SESSION_COOKIE_NAME]: "rejected" }),
      context("metrics"),
    );

    const cleared = setCookies(response);
    expect(cleared[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
    expect(cleared[REFRESH_COOKIE_NAME]).toContain("Max-Age=0");
    expect(response.status).toBe(401);
  });

  // AC-5. The backend's wording here is "Unauthorized: Invalid token", which is
  // both jargon and indistinguishable from a wrong password once it reaches the
  // UI. Having just ended the session, the proxy is the only thing that knows.
  it("answers with its own SESSION_EXPIRED body instead of the backend's", async () => {
    global.fetch = jest.fn().mockResolvedValue(upstream(401)) as unknown as typeof fetch;

    const response = await GET(
      request("metrics", { [SESSION_COOKIE_NAME]: "rejected" }),
      context("metrics"),
    );

    await expect(response.json()).resolves.toEqual({
      error: "Session expired",
      code: "SESSION_EXPIRED",
    });
  });

  // A request from another site never carries the Strict refresh cookie, so its failed refresh
  // tested nothing and ends nothing (ADR-0056).
  it.each(["cross-site", "same-site"])(
    "keeps both cookies when Sec-Fetch-Site is %s, and still answers SESSION_EXPIRED",
    async (site) => {
      global.fetch = jest.fn().mockResolvedValue(upstream(401)) as unknown as typeof fetch;
      const req = new NextRequest(new URL(METRICS_URL), {
        headers: { "sec-fetch-site": site },
      });
      req.cookies.set(SESSION_COOKIE_NAME, "rejected");

      const response = await GET(req, context("metrics"));

      expect(response.status).toBe(401);
      expect(response.headers.getSetCookie()).toEqual([]);
      await expect(response.json()).resolves.toEqual(
        expect.objectContaining({ code: "SESSION_EXPIRED" }),
      );
    },
  );

  it("still clears both cookies on the app's own request", async () => {
    global.fetch = jest.fn().mockResolvedValue(upstream(401)) as unknown as typeof fetch;
    const req = new NextRequest(new URL(METRICS_URL), {
      headers: { "sec-fetch-site": "same-origin" },
    });
    req.cookies.set(SESSION_COOKIE_NAME, "rejected");

    const response = await GET(req, context("metrics"));

    expect(setCookies(response)[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
    expect(setCookies(response)[REFRESH_COOKIE_NAME]).toContain("Max-Age=0");
  });

  it("leaves the session alone when refresh rescued it", async () => {
    mockRefresh.mockResolvedValue(refreshed("fresh", "rotated"));
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(upstream(401))
      .mockResolvedValueOnce(upstream(200)) as unknown as typeof fetch;

    const response = await GET(
      request("metrics", { [SESSION_COOKIE_NAME]: "expired", [REFRESH_COOKIE_NAME]: "r" }),
      context("metrics"),
    );

    expect(response.status).toBe(200);
    const cookies = setCookies(response);
    expect(cookies[SESSION_COOKIE_NAME]).toContain(`${SESSION_COOKIE_NAME}=fresh`);
    expect(cookies[SESSION_COOKIE_NAME]).not.toContain("Max-Age=0");
    expect(cookies[REFRESH_COOKIE_NAME]).toContain(`${REFRESH_COOKIE_NAME}=rotated`);
  });

  // #426, ADR-0091. Every other refusal still says "Session expired".
  it("says that the membership ended, and clears the session, when the user was removed", async () => {
    mockRefresh.mockResolvedValue({ ...REJECTED, reason: "membership_ended" });
    global.fetch = jest.fn().mockResolvedValue(upstream(401)) as unknown as typeof fetch;

    const response = await GET(
      request("metrics", { [SESSION_COOKIE_NAME]: "expired", [REFRESH_COOKIE_NAME]: "r" }),
      context("metrics"),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "Membership ended",
      code: "MEMBERSHIP_ENDED",
    });
    expect(setCookies(response)[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
    expect(setCookies(response)[REFRESH_COOKIE_NAME]).toContain("Max-Age=0");
  });

  // A refresh the backend could not answer has not ended the session (#220).
  it("keeps the session, and answers 502, when the refresh could not reach the backend", async () => {
    mockRefresh.mockResolvedValue(UNAVAILABLE);
    global.fetch = jest.fn().mockResolvedValue(upstream(401)) as unknown as typeof fetch;

    const response = await GET(
      request("metrics", { [SESSION_COOKIE_NAME]: "expired", [REFRESH_COOKIE_NAME]: "r" }),
      context("metrics"),
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ error: "The server could not be reached." });
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("passes a public path's own 401 through when the refresh could not reach the backend", async () => {
    // A wrong password on login is about the credentials, not the session.
    mockRefresh.mockResolvedValue(UNAVAILABLE);
    global.fetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "Invalid credentials" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      }),
    ) as typeof fetch;

    const response = await POST(
      request(LOGIN_PATH, { [SESSION_COOKIE_NAME]: "expired", [REFRESH_COOKIE_NAME]: "r" }, "POST"),
      context("auth", "login"),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ message: "Invalid credentials" });
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("does not clear anything on a public path", async () => {
    // A wrong password on `/auth/login` is a 401 about the credentials in the
    // request, not about the session — and the caller may not have one at all.
    global.fetch = jest.fn().mockResolvedValue(upstream(401)) as unknown as typeof fetch;

    const response = await POST(request(LOGIN_PATH, {}, "POST"), context("auth", "login"));

    expect(response.headers.getSetCookie()).toHaveLength(0);
  });

  it("redeems the refresh cookie the request carried", async () => {
    global.fetch = jest.fn().mockResolvedValue(upstream(401)) as unknown as typeof fetch;

    await GET(
      request("metrics", { [SESSION_COOKIE_NAME]: "t", [REFRESH_COOKIE_NAME]: "the-cookie" }),
      context("metrics"),
    );

    // This request names no address and no browser, so the refresh carries neither.
    expect(mockRefresh).toHaveBeenCalledWith("the-cookie", { address: null, userAgent: null });
  });
});

describe("a protected path reached with no session cookie", () => {
  // AC-5, the other half. This 401 never reaches the backend at all, so the
  // only body the UI can see is the one the proxy writes here.
  it("is denied with a tagged SESSION_EXPIRED body and never forwarded", async () => {
    global.fetch = jest.fn() as unknown as typeof fetch;

    const response = await GET(request("metrics"), context("metrics"));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "Session expired",
      code: "SESSION_EXPIRED",
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("logs no more than the first 200 characters of the path it was asked for", async () => {
    // The caller writes the path and needs no session to get it logged, and
    // every logged string is scrubbed by pattern, so its length is bounded.
    const stdout = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    global.fetch = jest.fn() as unknown as typeof fetch;
    const segment = "a".repeat(5_000);

    try {
      await GET(request(segment), context(segment));

      const lines = stdout.mock.calls.map(([line]) => JSON.parse(String(line)) as object);
      expect(lines).toEqual([
        expect.objectContaining({ msg: "proxy.unauthenticated", path: "a".repeat(200) }),
      ]);
    } finally {
      stdout.mockRestore();
    }
  });
});

describe("a backend the proxy cannot reach", () => {
  // The backend reports its own 5xx faults. This is the one it cannot: no
  // response ever arrived. It used to escape as an unhandled rejection.
  it("answers 502 and logs at error, which is what gets forwarded", async () => {
    const stdout = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    global.fetch = jest.fn().mockRejectedValue(new TypeError(FETCH_FAILED)) as typeof fetch;

    try {
      const response = await GET(
        request("metrics", { [SESSION_COOKIE_NAME]: "valid" }),
        context("metrics"),
      );

      expect(response.status).toBe(502);
      await expect(response.json()).resolves.toEqual({
        error: "The server could not be reached.",
      });
      const lines = stdout.mock.calls.map(([line]) => JSON.parse(String(line)) as object);
      expect(lines).toEqual([
        expect.objectContaining({
          level: "error",
          msg: "proxy.upstream_unreachable",
          path: "metrics",
          method: "GET",
        }),
      ]);
    } finally {
      stdout.mockRestore();
    }
  });
});

describe("a backend URL the environment refuses", () => {
  // getApiBaseUrl() throws in production when API_URL is unset or breaks the
  // transport rule (ADR-0068). Nothing may reach the network either way.
  it("answers 500 without calling the backend, and logs the refusal at error", async () => {
    mockApiBaseUrl = () => {
      throw new Error("[env] API_URL uses plain http to api.example.com");
    };
    const fetchMock = jest.fn();
    global.fetch = fetchMock as typeof fetch;

    const lines = await loggedLines(async () => {
      const response = await GET(
        request("metrics", { [SESSION_COOKIE_NAME]: "valid" }),
        context("metrics"),
      );
      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: "API base URL is not configured",
      });
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(lines).toEqual([
      expect.objectContaining({ level: "error", msg: "proxy.api_base_url_missing" }),
    ]);
  });
});

describe("a backend that goes away between the refresh and the retry", () => {
  /**
   * The refresh already rotated the token on the backend. Answering without the
   * new pair leaves the browser holding a redeemed refresh token; its next
   * refresh reads as replay and the backend revokes the whole session family.
   */
  it("still hands the rotated session to the browser on the 502", async () => {
    const stdout = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    mockRefresh.mockResolvedValue(refreshed("fresh", "rotated"));
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(upstream(401))
      .mockRejectedValueOnce(new TypeError(FETCH_FAILED)) as unknown as typeof fetch;

    try {
      const response = await GET(
        request("metrics", { [SESSION_COOKIE_NAME]: "expired", [REFRESH_COOKIE_NAME]: "r" }),
        context("metrics"),
      );

      expect(response.status).toBe(502);
      const cookies = setCookies(response);
      expect(cookies[SESSION_COOKIE_NAME]).toContain(`${SESSION_COOKIE_NAME}=fresh`);
      expect(cookies[REFRESH_COOKIE_NAME]).toContain(`${REFRESH_COOKIE_NAME}=rotated`);
    } finally {
      stdout.mockRestore();
    }
  });

  it("sets no cookies when nothing was refreshed", async () => {
    const stdout = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    global.fetch = jest.fn().mockRejectedValue(new TypeError(FETCH_FAILED)) as typeof fetch;

    try {
      const response = await GET(
        request("metrics", { [SESSION_COOKIE_NAME]: "valid" }),
        context("metrics"),
      );

      expect(setCookies(response)).toEqual({});
    } finally {
      stdout.mockRestore();
    }
  });
});

describe("the log context every line carries (kit security-logging)", () => {
  const SIGN_IN_FAILED = "proxy.sign_in.failed";
  const KEY = "k".repeat(32);
  const USER_A = "3f9c2a1e-7b4d-4c8a-9e21-5d6f7a8b9c0d";
  const USER_B = "9b1d4c2e-1a2b-4c3d-8e4f-0a1b2c3d4e5f";
  const EMAIL = "someone@example.test";
  const PASSWORD = "correct horse battery";
  const actorOf = (id: string) => createHmac("sha256", KEY).update(id).digest("hex").slice(0, 16);

  let stdout: jest.SpyInstance;
  const lines = () =>
    stdout.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);
  const sentIds = (fetchMock: jest.Mock) =>
    fetchMock.mock.calls.map(([, init]) =>
      new Headers((init as RequestInit).headers).get(REQUEST_ID_HEADER),
    );

  beforeEach(() => {
    mockLogActorKey = KEY;
    stdout = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    mockLogActorKey = undefined;
    stdout.mockRestore();
  });

  const signInRequest = (cookies: Record<string, string> = {}) => {
    const req = new NextRequest(new URL(`http://localhost:3000/api/proxy/${LOGIN_PATH}`), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
    Object.entries(cookies).forEach(([name, value]) => req.cookies.set(name, value));
    return req;
  };

  it("names the session's actor and the request id the backend was sent", async () => {
    const fetchMock = jest.fn().mockResolvedValue(upstream(500));
    global.fetch = fetchMock as unknown as typeof fetch;

    await GET(
      request("metrics", { [SESSION_COOKIE_NAME]: usableToken({ id: USER_A, email: EMAIL }) }),
      context("metrics"),
    );

    const [sent] = sentIds(fetchMock);
    expect(sent).toMatch(UUID_PATTERN);
    expect(lines()).toEqual([
      expect.objectContaining({
        msg: "proxy.upstream_error",
        actor: actorOf(USER_A),
        requestId: sent,
      }),
    ]);
    expect(JSON.stringify(lines())).not.toContain(USER_A);
    expect(JSON.stringify(lines())).not.toContain(EMAIL);
  });

  it("sends the same request id on the retry after a refresh, and logs the refresh with it", async () => {
    mockRefresh.mockResolvedValue(refreshed(usableToken({ id: USER_A }), "rotated"));
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(upstream(401))
      .mockResolvedValueOnce(upstream(200));
    global.fetch = fetchMock as unknown as typeof fetch;

    await GET(
      request("metrics", {
        [SESSION_COOKIE_NAME]: usableToken({ id: USER_A }),
        [REFRESH_COOKIE_NAME]: "r",
      }),
      context("metrics"),
    );

    const [first, retry] = sentIds(fetchMock);
    expect(retry).toBe(first);
    expect(lines()).toEqual([
      expect.objectContaining({ msg: "proxy.refreshed", actor: actorOf(USER_A), requestId: first }),
    ]);
  });

  // A forged token naming someone else, sent before the caller's real one: the
  // proxy forwards the last, so the actor must be the last's too.
  it("names the user whose token it forwards when the cookie is sent twice", async () => {
    const fetchMock = jest.fn().mockResolvedValue(upstream(500));
    global.fetch = fetchMock as unknown as typeof fetch;
    const real = usableToken({ id: USER_A });
    const req = new NextRequest(new URL(METRICS_URL), {
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=${usableToken({ id: USER_B })}; ${SESSION_COOKIE_NAME}=${real}`,
      },
    });

    await GET(req, context("metrics"));

    const sent = new Headers((fetchMock.mock.calls[0][1] as RequestInit).headers);
    expect(sent.get("authorization")).toBe(`Bearer ${real}`);
    expect(lines()[0]).toMatchObject({ actor: actorOf(USER_A) });
  });

  it("mints a different request id for each request", async () => {
    const fetchMock = jest.fn().mockResolvedValue(upstream(200));
    global.fetch = fetchMock as unknown as typeof fetch;

    await GET(request("metrics", { [SESSION_COOKIE_NAME]: "any" }), context("metrics"));
    await GET(request("metrics", { [SESSION_COOKIE_NAME]: "any" }), context("metrics"));

    const [one, two] = sentIds(fetchMock);
    expect(one).not.toBe(two);
  });

  // AC-4: the success half of ASVS 16.3.1 must name who signed in, not whoever
  // held the browser's previous cookie.
  it("names the issued session's actor on proxy.session.issued", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        upstreamJson(200, { status: "success", data: { token: usableToken({ id: USER_B }) } }),
      ) as unknown as typeof fetch;

    await POST(
      signInRequest({ [SESSION_COOKIE_NAME]: usableToken({ id: USER_A }) }),
      context("auth", "login"),
    );

    expect(lines()).toEqual([
      expect.objectContaining({ msg: "proxy.session.issued", actor: actorOf(USER_B) }),
    ]);
  });

  describe("a refused sign-in (AC-5)", () => {
    it.each([401, 429])("is logged at warn with its status, %i", async (status) => {
      global.fetch = jest
        .fn()
        .mockResolvedValue(
          upstreamJson(status, { status: "fail", message: `refused for ${EMAIL}` }),
        ) as unknown as typeof fetch;

      await POST(signInRequest(), context("auth", "login"));

      const logged = lines();
      expect(logged).toEqual([
        expect.objectContaining({ level: "warn", msg: SIGN_IN_FAILED, status }),
      ]);
      // No session cookie: no actor. And nothing the user typed, anywhere.
      expect(logged[0]).not.toHaveProperty("actor");
      expect(logged[0].requestId).toMatch(UUID_PATTERN);
      const text = JSON.stringify(logged);
      expect(text).not.toContain(EMAIL);
      expect(text).not.toContain(PASSWORD);
    });

    // The backend's router ignores case, so the proxy's test must too.
    it("is logged for the path in another case, which reaches the same handler", async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValue(upstreamJson(401, { status: "fail" })) as unknown as typeof fetch;
      const req = new NextRequest(new URL("http://localhost:3000/api/proxy/Auth/Login"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
      });

      await POST(req, context("Auth", "Login"));

      expect(lines()).toEqual([expect.objectContaining({ msg: SIGN_IN_FAILED, status: 401 })]);
    });

    // D-05: the sign-in does not check the cookie the browser still holds, so
    // its actor would be anyone's the caller chose. None until one is issued.
    it("names no actor from a session cookie the browser still holds", async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValue(upstreamJson(401, { status: "fail" })) as unknown as typeof fetch;

      await POST(
        signInRequest({ [SESSION_COOKIE_NAME]: usableToken({ id: USER_A }) }),
        context("auth", "login"),
      );

      expect(lines()).toEqual([expect.objectContaining({ msg: SIGN_IN_FAILED })]);
      expect(lines()[0]).not.toHaveProperty("actor");
    });

    it("is not logged for a validation failure", async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValue(upstreamJson(400, { status: "fail" })) as unknown as typeof fetch;

      await POST(signInRequest(), context("auth", "login"));

      expect(lines().map((line) => line.msg)).not.toContain(SIGN_IN_FAILED);
    });

    it("is not logged for another public path's 401", async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValue(upstreamJson(401, { status: "fail" })) as unknown as typeof fetch;

      await POST(request("auth/register", {}, "POST"), context("auth", "register"));

      expect(lines().map((line) => line.msg)).not.toContain(SIGN_IN_FAILED);
    });
  });

  it("carries no actor at all without a key", async () => {
    mockLogActorKey = undefined;
    global.fetch = jest.fn().mockResolvedValue(upstream(500)) as unknown as typeof fetch;

    await GET(
      request("metrics", { [SESSION_COOKIE_NAME]: usableToken({ id: USER_A }) }),
      context("metrics"),
    );

    expect(lines()[0]).not.toHaveProperty("actor");
    expect(lines()[0].requestId).toMatch(UUID_PATTERN);
  });
});

describe("a backend 5xx", () => {
  it("passes through, logged at warn with the request id the backend was sent", async () => {
    const stdout = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    // The backend echoes the id it was sent, as lakira-backend's middleware does.
    const fetchMock = jest.fn((_url: string, init: RequestInit) => {
      const failed = upstream(500);
      failed.headers.set(REQUEST_ID_HEADER, new Headers(init.headers).get(REQUEST_ID_HEADER) ?? "");
      return Promise.resolve(failed);
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    try {
      const response = await GET(
        request("metrics", { [SESSION_COOKIE_NAME]: "valid" }),
        context("metrics"),
      );

      const sentId = new Headers((fetchMock.mock.calls[0][1] as RequestInit).headers).get(
        REQUEST_ID_HEADER,
      );
      expect(response.status).toBe(500);
      expect(response.headers.get(REQUEST_ID_HEADER)).toBe(sentId);
      const lines = stdout.mock.calls.map(([line]) => JSON.parse(String(line)) as object);
      expect(lines).toEqual([
        expect.objectContaining({
          level: "warn",
          msg: "proxy.upstream_error",
          status: 500,
          requestId: sentId,
        }),
      ]);
    } finally {
      stdout.mockRestore();
    }
  });
});

/** A backend response with a real body, as the error-body filter reads it. */
const upstreamBody = (status: number, text: string, contentType = "application/json") =>
  new Response(text, { status, headers: { "content-type": contentType } });

/** The structured lines the logger wrote to stdout while `run` ran. */
const loggedLines = async (run: () => Promise<unknown>) => {
  const stdout = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
  try {
    await run();
    return stdout.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);
  } finally {
    stdout.mockRestore();
  }
};

// ADR-0034: an error body reaches the browser only as the keys `normalizeApiError` reads. The
// filter's own cases are in `src/lib/__tests__/proxy-error-body.test.ts`; these show the proxy
// applies it, and to what.
describe("an upstream error body", () => {
  const SESSION = { [SESSION_COOKIE_NAME]: "valid" };

  it("reaches the browser as the allowlisted keys only, as JSON", async () => {
    global.fetch = jest.fn().mockResolvedValue(
      upstreamBody(
        400,
        JSON.stringify({
          status: "fail",
          message: "Validation failed",
          errors: [{ field: "body.name", message: "Required", received: "undefined" }],
          query: "SELECT 1",
        }),
      ),
    ) as typeof fetch;

    const response = await GET(request("metrics", SESSION), context("metrics"));

    expect(response.status).toBe(400);
    expect(response.headers.get(CONTENT_TYPE)).toBe(JSON_UTF8);
    await expect(response.json()).resolves.toEqual({
      status: "fail",
      message: "Validation failed",
      errors: [{ field: "body.name", message: "Required" }],
    });
  });

  it("drops a 5xx's stack and keeps its request id header", async () => {
    const failed = upstreamBody(
      500,
      JSON.stringify({ status: "error", message: "Something went wrong!", stack: "Error: at db" }),
    );
    failed.headers.set(REQUEST_ID_HEADER, "req-500");
    global.fetch = jest.fn().mockResolvedValue(failed) as typeof fetch;

    const response = await GET(request("metrics", SESSION), context("metrics"));

    expect(response.status).toBe(500);
    expect(response.headers.get(REQUEST_ID_HEADER)).toBe("req-500");
    await expect(response.json()).resolves.toEqual({
      status: "error",
      message: "Something went wrong!",
    });
  });

  it("drops a body that is not JSON, says so in the log, and never logs the body", async () => {
    const html = "<html><body>502 Bad Gateway at 10.0.0.12</body></html>";
    global.fetch = jest
      .fn()
      .mockResolvedValue(upstreamBody(502, html, "text/html")) as typeof fetch;

    let response: Response | undefined;
    const lines = await loggedLines(async () => {
      response = await GET(request("metrics", SESSION), context("metrics"));
    });

    expect(response?.status).toBe(502);
    expect(response?.headers.get(CONTENT_TYPE)).toBeNull();
    await expect(response?.text()).resolves.toBe("");
    expect(lines).toContainEqual(
      expect.objectContaining({
        level: "info",
        msg: "proxy.error_body_dropped",
        path: "metrics",
        status: 502,
        reason: "not_json",
      }),
    );
    expect(JSON.stringify(lines)).not.toContain("10.0.0.12");
  });

  it("drops a body larger than the cap without reading all of it", async () => {
    const huge = JSON.stringify({ message: "x".repeat(MAX_ERROR_BODY_BYTES) });
    global.fetch = jest.fn().mockResolvedValue(upstreamBody(400, huge)) as typeof fetch;

    let response: Response | undefined;
    const lines = await loggedLines(async () => {
      response = await GET(request("metrics", SESSION), context("metrics"));
    });

    expect(response?.status).toBe(400);
    await expect(response?.text()).resolves.toBe("");
    expect(lines).toContainEqual(
      expect.objectContaining({ msg: "proxy.error_body_dropped", reason: "too_large" }),
    );
  });

  it("passes an empty error body through quietly", async () => {
    global.fetch = jest.fn().mockResolvedValue(upstreamBody(404, "")) as typeof fetch;

    let response: Response | undefined;
    const lines = await loggedLines(async () => {
      response = await GET(request("metrics", SESSION), context("metrics"));
    });

    expect(response?.status).toBe(404);
    await expect(response?.text()).resolves.toBe("");
    expect(lines).toEqual([]);
  });

  it("leaves a success body exactly as the backend sent it", async () => {
    const body = JSON.stringify({ status: "success", data: { id: "m-1" }, extra: true });
    global.fetch = jest.fn().mockResolvedValue(upstreamBody(200, body)) as typeof fetch;

    const response = await GET(request("metrics", SESSION), context("metrics"));

    await expect(response.text()).resolves.toBe(body);
  });

  it("still answers a session refresh could not rescue in its own words", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        upstreamBody(401, JSON.stringify({ status: "fail", message: "Unauthorized" })),
      ) as typeof fetch;

    const response = await GET(request("metrics", SESSION), context("metrics"));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual(
      expect.objectContaining({ code: "SESSION_EXPIRED" }),
    );
  });
});

describe("a path that tries to leave the API base", () => {
  /**
   * Next decodes each segment before the handler sees it, so `..%2f..%2fhealth`
   * arrives as the single segment `../../health`. Joined raw into a URL, that
   * climbed out of `/api/v1` to any path on the backend's origin, with the
   * caller's bearer token attached (audit 2026-10-04, N1).
   */
  const SESSION = { [SESSION_COOKIE_NAME]: "any-value" };

  it.each([
    ["an encoded slash inside one segment", ["../../health"]],
    ["a dot-dot segment of its own", ["..", "..", "health"]],
    ["a dot-dot after a public path", ["auth", "login", "..", "..", "..", "health"]],
    ["a backslash", ["..\\..\\health"]],
    ["a single dot", ["metrics", "."]],
    ["an empty segment", ["metrics", ""]],
  ])("is refused with 400 and never forwarded: %s", async (_label, segments) => {
    global.fetch = jest.fn() as unknown as typeof fetch;

    const response = await GET(request("x", SESSION), context(...segments));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Invalid path" });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("is refused before the session check, so a caller with no cookie gets 400 too", async () => {
    global.fetch = jest.fn() as unknown as typeof fetch;

    const response = await GET(request("x"), context("..", "health"));

    expect(response.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["a literal percent-encoded dot-dot", ["%2e%2e", "health"], "/api/v1/%252e%252e/health"],
    ["a question mark", ["metrics?admin=1"], "/api/v1/metrics%3Fadmin%3D1"],
    ["a hash", ["metrics#frag", "abc"], "/api/v1/metrics%23frag/abc"],
  ])("keeps %s inside one path component", async (_label, segments, pathname) => {
    const fetchMock = jest.fn().mockResolvedValue(upstream(200));
    global.fetch = fetchMock as unknown as typeof fetch;

    await GET(request("x", SESSION), context(...segments));

    const target = fetchMock.mock.calls[0][0] as URL;
    expect(target.origin).toBe("http://backend.test");
    expect(target.pathname).toBe(pathname);
    expect(target.search).toBe("");
  });

  it("forwards an ordinary path and its query exactly as before", async () => {
    const fetchMock = jest.fn().mockResolvedValue(upstream(200));
    global.fetch = fetchMock as unknown as typeof fetch;

    await GET(
      request("metrics/8f14e45f-ceea-467f-a9d1-3f0b2c1d9e77?limit=10&sort=name", SESSION),
      context("metrics", "8f14e45f-ceea-467f-a9d1-3f0b2c1d9e77"),
    );

    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "http://backend.test/api/v1/metrics/8f14e45f-ceea-467f-a9d1-3f0b2c1d9e77?limit=10&sort=name",
    );
  });
});

describe("the headers a request carries to the backend", () => {
  it("leaves out the ones the proxy must not forward, and sends its own request id", async () => {
    const fetchMock = jest.fn().mockResolvedValue(upstream(200));
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = request("metrics", { [SESSION_COOKIE_NAME]: "any-value" });
    req.headers.set(REQUEST_ID_HEADER, "chosen-by-the-browser");
    req.headers.set("host", "localhost:3000");
    req.headers.set("connection", "keep-alive");
    req.headers.set(CONTENT_LENGTH, "0");
    req.headers.set("accept-language", "id-ID");

    await GET(req, context("metrics"));

    const sent = (fetchMock.mock.calls[0][1] as RequestInit).headers as Headers;
    // The backend takes an incoming id as the request's own, so a forwarded one
    // would let a browser choose what is written on the backend's log lines.
    // The proxy sends the one it minted for its own lines instead (D-04).
    expect(sent.get(REQUEST_ID_HEADER)).not.toBe("chosen-by-the-browser");
    expect(sent.get(REQUEST_ID_HEADER)).toMatch(UUID_PATTERN);
    expect(sent.has("host")).toBe(false);
    expect(sent.has("connection")).toBe(false);
    expect(sent.has(CONTENT_LENGTH)).toBe(false);
    expect(sent.get("accept-language")).toBe("id-ID");
  });

  /** The headers of the nth call the proxy made to the backend. */
  const sentHeaders = (fetchMock: jest.Mock, call = 0) =>
    (fetchMock.mock.calls[call][1] as RequestInit).headers as Headers;

  // AC-4 of #305: the browser's cookies are the proxy's to read. They name the
  // refresh cookie as the backend does not, and carry the access token, which
  // goes as the bearer header (ADR-0066).
  it("does not forward the browser's cookies", async () => {
    const fetchMock = jest.fn().mockResolvedValue(upstream(200));
    global.fetch = fetchMock as unknown as typeof fetch;

    await GET(
      request("metrics", { [SESSION_COOKIE_NAME]: "session", [REFRESH_COOKIE_NAME]: "r1" }),
      context("metrics"),
    );

    expect(sentHeaders(fetchMock).has("cookie")).toBe(false);
    expect(sentHeaders(fetchMock).get("authorization")).toBe("Bearer session");
  });

  // AC-2 of #305: switch-org rotates the caller's session and answers 401
  // without the refresh cookie, under the backend's name (lakira-backend #428).
  it("sends the refresh cookie under the backend's name, and nothing else, to switch-org", async () => {
    const fetchMock = jest.fn().mockResolvedValue(upstream(400));
    global.fetch = fetchMock as unknown as typeof fetch;

    await POST(
      request(
        SWITCH_PATH,
        { [SESSION_COOKIE_NAME]: "session", [REFRESH_COOKIE_NAME]: "r1", theme: "dark" },
        "POST",
      ),
      context(...SWITCH_SEGMENTS),
    );

    expect(sentHeaders(fetchMock).get("cookie")).toBe(`${BACKEND_REFRESH_COOKIE_NAME}=r1`);
  });

  // lakira-backend #469: the list reads the cookie to mark the caller's own
  // session, and ending the others to know which one stays (ADR-0073).
  // lakira-backend #540: leaving an organization rotates it, as a switch does.
  it.each([
    ["auth/leave-org", POST, "POST"],
    ["auth/sessions", GET, "GET"],
    ["auth/sessions/end-others", POST, "POST"],
  ] as const)(
    "sends the refresh cookie, and nothing else, to %s",
    async (path, handler, method) => {
      const fetchMock = jest.fn().mockResolvedValue(upstream(400));
      global.fetch = fetchMock as unknown as typeof fetch;

      await handler(
        request(
          path,
          { [SESSION_COOKIE_NAME]: "session", [REFRESH_COOKIE_NAME]: "r1", theme: "dark" },
          method,
        ),
        context(...path.split("/")),
      );

      expect(sentHeaders(fetchMock).get("cookie")).toBe(`${BACKEND_REFRESH_COOKIE_NAME}=r1`);
    },
  );

  it("sends no cookie to end one session, which the backend finds by its id", async () => {
    const fetchMock = jest.fn().mockResolvedValue(upstream(400));
    global.fetch = fetchMock as unknown as typeof fetch;
    const segments = ["auth", "sessions", "0b7f3f0e-6d0c-4c0e-9d3b-6a2f4f1f2a10", "end"];

    await POST(
      request(
        segments.join("/"),
        { [SESSION_COOKIE_NAME]: "session", [REFRESH_COOKIE_NAME]: "r1" },
        "POST",
      ),
      context(...segments),
    );

    expect(sentHeaders(fetchMock).has("cookie")).toBe(false);
  });

  // Without the refresh cookie the backend answers 401, and a session with no
  // refresh cookie cannot be refreshed: it is over, and both cookies go.
  it("sends no cookie to switch-org without a refresh cookie, and ends the session on its 401", async () => {
    const fetchMock = jest.fn().mockResolvedValue(upstream(401));
    global.fetch = fetchMock as unknown as typeof fetch;

    const response = await POST(
      request(SWITCH_PATH, { [SESSION_COOKIE_NAME]: "session" }, "POST"),
      context(...SWITCH_SEGMENTS),
    );

    expect(sentHeaders(fetchMock).has("cookie")).toBe(false);
    expect(response.status).toBe(401);
    const cookies = setCookies(response);
    expect(cookies[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
    expect(cookies[REFRESH_COOKIE_NAME]).toContain("Max-Age=0");
  });

  // AC-3 of #305: the refresh redeemed the browser's token, and the backend
  // revokes the whole family when a redeemed one comes back.
  it("retries switch-org with no refresh cookie when the refresh rotated none", async () => {
    mockRefresh.mockResolvedValue(refreshed(usableToken(), null));
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(upstream(401))
      .mockResolvedValueOnce(upstream(400));
    global.fetch = fetchMock as unknown as typeof fetch;

    await POST(
      request(
        SWITCH_PATH,
        { [SESSION_COOKIE_NAME]: "expired", [REFRESH_COOKIE_NAME]: "r" },
        "POST",
      ),
      context(...SWITCH_SEGMENTS),
    );

    expect(sentHeaders(fetchMock, 0).get("cookie")).toBe(`${BACKEND_REFRESH_COOKIE_NAME}=r`);
    expect(sentHeaders(fetchMock, 1).has("cookie")).toBe(false);
  });
});

describe("the client address a request carries to the backend", () => {
  const PROXY_REPORTED = "203.0.113.7";
  const FORWARDED_FOR = "x-forwarded-for";

  const sentHeaders = async (headers: Record<string, string>) => {
    const fetchMock = jest.fn().mockResolvedValue(upstream(200));
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = request("metrics", { [SESSION_COOKIE_NAME]: "any-value" });
    Object.entries(headers).forEach(([name, value]) => req.headers.set(name, value));
    await GET(req, context("metrics"));

    return (fetchMock.mock.calls[0][1] as RequestInit).headers as Headers;
  };

  it("is the address the reverse proxy reported", async () => {
    const sent = await sentHeaders({ [FORWARDED_FOR]: PROXY_REPORTED });

    expect(sent.get(FORWARDED_FOR)).toBe(PROXY_REPORTED);
  });

  it("cannot be chosen by the browser through any of the headers that name a client", async () => {
    const sent = await sentHeaders({
      [FORWARDED_FOR]: `198.51.100.9, ${PROXY_REPORTED}`,
      "x-real-ip": "198.51.100.9",
      forwarded: "for=198.51.100.9",
    });

    expect(sent.get(FORWARDED_FOR)).toBe(PROXY_REPORTED);
    expect(sent.has("x-real-ip")).toBe(false);
    expect(sent.has("forwarded")).toBe(false);
  });

  it("is left out when the reported entry is not an address", async () => {
    const sent = await sentHeaders({ [FORWARDED_FOR]: `${PROXY_REPORTED}, unknown` });

    expect(sent.has(FORWARDED_FOR)).toBe(false);
  });

  it("goes with the retry after a refresh too", async () => {
    mockRefresh.mockResolvedValue(refreshed("fresh", "rotated"));
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(upstream(401))
      .mockResolvedValueOnce(upstream(200));
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = request("metrics", {
      [SESSION_COOKIE_NAME]: "expired",
      [REFRESH_COOKIE_NAME]: "r",
    });
    req.headers.set(FORWARDED_FOR, PROXY_REPORTED);
    await GET(req, context("metrics"));

    const retried = (fetchMock.mock.calls[1][1] as RequestInit).headers as Headers;
    expect(retried.get(FORWARDED_FOR)).toBe(PROXY_REPORTED);
  });

  it("goes with the refresh itself, beside the browser's name (ADR-0050, ADR-0075)", async () => {
    mockRefresh.mockResolvedValue(REJECTED);
    global.fetch = jest.fn().mockResolvedValue(upstream(401)) as unknown as typeof fetch;

    const req = request("metrics", {
      [SESSION_COOKIE_NAME]: "expired",
      [REFRESH_COOKIE_NAME]: "r",
    });
    req.headers.set(FORWARDED_FOR, `198.51.100.9, ${PROXY_REPORTED}`);
    req.headers.set("user-agent", "Firefox/140.0");
    await GET(req, context("metrics"));

    expect(mockRefresh).toHaveBeenCalledWith("r", {
      address: PROXY_REPORTED,
      userAgent: "Firefox/140.0",
    });
  });
});

describe("a response that issues an access token", () => {
  /**
   * The browser used to receive the token in the body, read it in JavaScript
   * and post it to `/api/auth/session` to be stored (audit 2026-10-04, N3). The
   * proxy now stores it itself and removes it from what the browser sees
   * (ADR-0025).
   */
  const SESSION = { [SESSION_COOKIE_NAME]: usableToken() };

  // AC-1 to AC-4, and AC-5 for the two that also return a user.
  it.each([
    ["auth/login", ["auth", "login"], 200, { user: USER }, {}],
    ["auth/register", ["auth", "register"], 201, { user: USER }, {}],
    [SWITCH_PATH, SWITCH_SEGMENTS, 200, {}, SESSION],
    ["auth/leave-org", ["auth", "leave-org"], 200, {}, SESSION],
    ["auth/refresh", ["auth", "refresh"], 200, {}, {}],
  ])(
    "stores the token from %s as the session cookie and strips it from the body",
    async (path, segments, status, rest, cookies) => {
      const token = usableToken({ organizationId: "org-2" });
      global.fetch = jest
        .fn()
        .mockResolvedValue(
          upstreamJson(status, { status: "success", data: { token, ...rest } }),
        ) as unknown as typeof fetch;

      const response = await POST(request(path, cookies, "POST"), context(...segments));

      expect(response.status).toBe(status);

      const cookie = setCookies(response)[SESSION_COOKIE_NAME];
      expect(cookie).toContain(`${SESSION_COOKIE_NAME}=${token}`);
      expect(cookie).toContain("HttpOnly");
      expect(cookie).toContain("Secure");
      expect(cookie).toContain("Path=/");

      const text = await response.text();
      expect(text).not.toContain(token);
      expect(JSON.parse(text)).toEqual({ status: "success", data: rest });
    },
  );

  // A switch made with an expired access token: the first call is a 401, the
  // proxy refreshes and retries, and the retry issues a token of its own. The
  // refresh obtained a token for the OLD organization; the one the backend just
  // issued is for the new one and has to be the cookie that survives, beside the
  // refresh cookie the switch issued.
  it("lets a newly issued session win over one a refresh obtained on the way", async () => {
    const refreshedOldOrg = usableToken({ organizationId: "org-old" });
    const issuedNewOrg = usableToken({ organizationId: "org-new" });
    mockRefresh.mockResolvedValue(refreshed(refreshedOldOrg, "rotated-old-org"));
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(upstream(401))
      .mockResolvedValueOnce(
        upstreamJson(200, { status: "success", data: { token: issuedNewOrg } }, [
          `${BACKEND_REFRESH_COOKIE_NAME}=issued-new-org; Path=/api/v1/auth/refresh; HttpOnly`,
        ]),
      ) as unknown as typeof fetch;

    const response = await POST(
      request(
        SWITCH_PATH,
        { [SESSION_COOKIE_NAME]: "expired", [REFRESH_COOKIE_NAME]: "r" },
        "POST",
      ),
      context(...SWITCH_SEGMENTS),
    );

    // AC-3 of #305: the retry carries the token the refresh rotated to. The one
    // it redeemed, sent again, would read as reuse and revoke the whole family.
    const sentCookie = (call: number) =>
      ((jest.mocked(global.fetch).mock.calls[call][1] as RequestInit).headers as Headers).get(
        "cookie",
      );
    expect(sentCookie(0)).toBe(`${BACKEND_REFRESH_COOKIE_NAME}=r`);
    expect(sentCookie(1)).toBe(`${BACKEND_REFRESH_COOKIE_NAME}=rotated-old-org`);

    expect(response.status).toBe(200);
    const cookies = setCookies(response);
    expect(cookies[SESSION_COOKIE_NAME]).toContain(`${SESSION_COOKIE_NAME}=${issuedNewOrg}`);
    expect(cookies[REFRESH_COOKIE_NAME]).toContain(`${REFRESH_COOKIE_NAME}=issued-new-org`);
    expect(response.headers.getSetCookie().join("\n")).not.toContain(refreshedOldOrg);
    expect(response.headers.getSetCookie().join("\n")).not.toContain("rotated-old-org");
  });

  it("ends the session, refreshed cookies included, when the retried call issues no usable token", async () => {
    mockRefresh.mockResolvedValue(refreshed(usableToken(), "rotated"));
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(upstream(401))
      .mockResolvedValueOnce(
        upstreamJson(200, { status: "success", data: {} }),
      ) as unknown as typeof fetch;

    const response = await POST(
      request(
        SWITCH_PATH,
        { [SESSION_COOKIE_NAME]: "expired", [REFRESH_COOKIE_NAME]: "r" },
        "POST",
      ),
      context(...SWITCH_SEGMENTS),
    );

    expect(response.status).toBe(502);
    const cookies = setCookies(response);
    expect(cookies[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
    expect(cookies[REFRESH_COOKIE_NAME]).toContain("Max-Age=0");
    expect(cookies[REFRESH_COOKIE_NAME]).not.toContain("rotated");
  });

  // AC-6.
  it.each([
    ["no token at all", { user: USER }],
    ["a token that is not a JWT", { token: "not-a-jwt", user: USER }],
    ["an expired token", { token: usableToken({ exp: 1 }), user: USER }],
    ["a token that is not a string", { token: { nested: usableToken() } }],
    ["no data object", undefined],
  ])("answers 502 and ends the session when a success carries %s", async (_label, data) => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        upstreamJson(200, { status: "success", data }, [
          `${BACKEND_REFRESH_COOKIE_NAME}=new-org; Path=/api/v1/auth/refresh; HttpOnly`,
        ]),
      ) as unknown as typeof fetch;

    const response = await POST(request(SWITCH_PATH, SESSION, "POST"), context(...SWITCH_SEGMENTS));

    expect(response.status).toBe(502);

    const cookies = setCookies(response);
    expect(cookies[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
    expect(cookies[REFRESH_COOKIE_NAME]).toContain("Max-Age=0");
    expect(cookies[REFRESH_COOKIE_NAME]).not.toContain("new-org");

    const text = await response.text();
    expect(text).not.toContain("eyJ");
    expect(text).not.toContain("not-a-jwt");
  });

  it("answers 502 when the success body is not JSON", async () => {
    const broken = upstreamJson(200, null);
    (broken as unknown as { text: () => Promise<string> }).text = () => Promise.resolve("<html>");
    global.fetch = jest.fn().mockResolvedValue(broken) as unknown as typeof fetch;

    const response = await POST(request(LOGIN_PATH, {}, "POST"), context("auth", "login"));

    expect(response.status).toBe(502);
    expect(setCookies(response)[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
  });

  // AC-7. Filtered like any error body since ADR-0034; this envelope has nothing to drop.
  it("forwards an error on a token-issuing path filtered, and sets no session", async () => {
    const stream = new Response(JSON.stringify({ status: "fail", message: "Invalid" })).body;
    const failed = upstream(401);
    (failed as unknown as { body: unknown }).body = stream;
    global.fetch = jest.fn().mockResolvedValue(failed) as unknown as typeof fetch;

    const response = await POST(request(LOGIN_PATH, {}, "POST"), context("auth", "login"));

    expect(response.status).toBe(401);
    expect(setCookies(response)[SESSION_COOKIE_NAME]).toBeUndefined();
    await expect(response.json()).resolves.toEqual({ status: "fail", message: "Invalid" });
  });

  it("leaves a token in the body of any other path alone", async () => {
    const stream = new Response(JSON.stringify({ data: { token: "api-key-for-something" } })).body;
    const other = upstream(200);
    (other as unknown as { body: unknown }).body = stream;
    global.fetch = jest.fn().mockResolvedValue(other) as unknown as typeof fetch;

    const response = await POST(request("metrics", SESSION, "POST"), context("metrics"));

    expect(setCookies(response)[SESSION_COOKIE_NAME]).toBeUndefined();
    await expect(response.json()).resolves.toEqual({ data: { token: "api-key-for-something" } });
  });

  it("does not treat a GET on a token-issuing path as issuing one", async () => {
    global.fetch = jest.fn().mockResolvedValue(upstream(200)) as unknown as typeof fetch;

    const response = await GET(request(LOGIN_PATH), context("auth", "login"));

    expect(response.status).toBe(200);
    expect(setCookies(response)[SESSION_COOKIE_NAME]).toBeUndefined();
  });
});

describe("a request body", () => {
  // The backend's own limit (REQUEST_BODY_LIMIT, "1mb", which body-parser reads as 1 MiB), and
  // the 413 envelope its contract declares for a body past it (ADR-0055).
  const CAP = 1024 * 1024;
  const TOO_LARGE = { status: "fail", message: "request entity too large" };
  const SESSION = { [SESSION_COOKIE_NAME]: "a-session" };

  /** A body streamed in 64 KiB chunks, so nothing declares its length. */
  const streamOf = (bytes: Uint8Array) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (let offset = 0; offset < bytes.byteLength; offset += 64 * 1024) {
          controller.enqueue(bytes.slice(offset, offset + 64 * 1024));
        }
        controller.close();
      },
    });

  const post = (
    path: string,
    bytes: Uint8Array,
    { cookies = {}, declaredLength }: { cookies?: Record<string, string>; declaredLength?: number },
  ) => {
    const headers = new Headers({ "content-type": "application/json" });
    if (declaredLength !== undefined) headers.set(CONTENT_LENGTH, String(declaredLength));
    const req = new NextRequest(new URL(`http://localhost:3000/api/proxy/${path}`), {
      method: "POST",
      headers,
      body: streamOf(bytes),
      duplex: "half",
    } as ConstructorParameters<typeof NextRequest>[1]);
    Object.entries(cookies).forEach(([name, value]) => req.cookies.set(name, value));
    return req;
  };

  /** The bytes `fetch` was given for its nth call, whatever type the route sent them as. */
  const sentBytes = (call: number) => {
    const init = (global.fetch as jest.Mock).mock.calls[call][1] as RequestInit;
    return new Uint8Array(init.body as ArrayBuffer | Uint8Array);
  };

  it.each([
    ["a public path", LOGIN_PATH, {}],
    ["a protected path with a session cookie", "metrics", SESSION],
  ])(
    "one byte over the cap, streamed to %s, is refused with 413 and never forwarded",
    async (_target, path, cookies) => {
      global.fetch = jest.fn().mockResolvedValue(upstream(200)) as unknown as typeof fetch;

      const response = await POST(
        post(path, new Uint8Array(CAP + 1), { cookies }),
        context(...path.split("/")),
      );

      expect(response.status).toBe(413);
      await expect(response.json()).resolves.toEqual(TOO_LARGE);
      expect(global.fetch).not.toHaveBeenCalled();
    },
  );

  // The body sent is small, so only the declared length can refuse it.
  it.each([
    ["a public path", LOGIN_PATH, {}],
    ["a protected path with a session cookie", "metrics", SESSION],
  ])(
    "a declared length over the cap, to %s, is refused with 413 and never forwarded",
    async (_target, path, cookies) => {
      global.fetch = jest.fn().mockResolvedValue(upstream(200)) as unknown as typeof fetch;

      const response = await POST(
        post(path, new TextEncoder().encode("{}"), { cookies, declaredLength: CAP + 1 }),
        context(...path.split("/")),
      );

      expect(response.status).toBe(413);
      await expect(response.json()).resolves.toEqual(TOO_LARGE);
      expect(global.fetch).not.toHaveBeenCalled();
    },
  );

  it("at the cap is forwarded byte for byte, bytes that are not UTF-8 included", async () => {
    global.fetch = jest.fn().mockResolvedValue(upstream(200)) as unknown as typeof fetch;
    const bytes = new Uint8Array(CAP).fill(0x7b);
    bytes[0] = 0xff;
    bytes[CAP - 1] = 0xc3;

    const response = await POST(
      post("metrics", bytes, { cookies: { [SESSION_COOKIE_NAME]: "valid" } }),
      context("metrics"),
    );

    expect(response.status).toBe(200);
    expect(Buffer.from(sentBytes(0)).equals(Buffer.from(bytes))).toBe(true);
  });

  it("is sent again, the same bytes, on the retry after a refresh", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(upstream(401))
      .mockResolvedValueOnce(upstream(200)) as unknown as typeof fetch;
    mockRefresh.mockResolvedValue(refreshed("new-access", "new-refresh"));
    const bytes = new TextEncoder().encode('{"name":"Steps"}');

    const response = await POST(
      post("metrics", bytes, { cookies: { [SESSION_COOKIE_NAME]: "expired" } }),
      context("metrics"),
    );

    expect(response.status).toBe(200);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(Buffer.from(sentBytes(0)).equals(Buffer.from(bytes))).toBe(true);
    expect(Buffer.from(sentBytes(1)).equals(Buffer.from(bytes))).toBe(true);
  });

  it("over the cap is logged once, without the body", async () => {
    const stdout = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    global.fetch = jest.fn() as unknown as typeof fetch;

    try {
      await POST(post(LOGIN_PATH, new Uint8Array(CAP + 1), {}), context("auth", "login"));

      const lines = stdout.mock.calls.map(([line]) => JSON.parse(String(line)) as object);
      expect(lines).toEqual([
        expect.objectContaining({
          msg: "proxy.request_too_large",
          path: LOGIN_PATH,
          method: "POST",
          maxBytes: CAP,
        }),
      ]);
    } finally {
      stdout.mockRestore();
    }
  });
});

describe("a state-changing request from another origin", () => {
  // Refused before the session check and before any of the body is read (ADR-0056).
  const REFUSED = { error: "Cross-origin request refused", code: "CROSS_ORIGIN" };
  const SESSION = { [SESSION_COOKIE_NAME]: "a-session" };
  const APP_HOST = "localhost:3000";
  const CROSS_SITE = { "sec-fetch-site": "cross-site" };

  const send = (
    path: string,
    headers: Record<string, string>,
    {
      method = "POST",
      cookies = SESSION,
    }: { method?: string; cookies?: Record<string, string> } = {},
  ) => {
    const req = new NextRequest(new URL(`http://${APP_HOST}/api/proxy/${path}`), {
      method,
      headers: { host: APP_HOST, "content-type": "text/plain", ...headers },
      ...(method === "GET" ? {} : { body: "{}" }),
    });
    Object.entries(cookies).forEach(([name, value]) => req.cookies.set(name, value));
    return req;
  };

  const forwarded = () => {
    global.fetch = jest.fn().mockResolvedValue(upstream(200)) as unknown as typeof fetch;
    return global.fetch as jest.Mock;
  };

  it.each([
    ["Sec-Fetch-Site cross-site, with a session", "metrics", CROSS_SITE, SESSION],
    ["Sec-Fetch-Site cross-site, to sign-in", LOGIN_PATH, CROSS_SITE, {}],
    ["Sec-Fetch-Site same-site", "metrics", { "sec-fetch-site": "same-site" }, SESSION],
    [
      "a foreign Origin without Sec-Fetch-Site",
      "metrics",
      { origin: "https://other.test" },
      SESSION,
    ],
    ["Origin null", "metrics", { origin: "null" }, SESSION],
  ])("refuses %s with 403 and forwards nothing", async (_label, path, headers, cookies) => {
    const fetchMock = forwarded();

    const response = await POST(send(path, headers, { cookies }), context(...path.split("/")));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(REFUSED);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a protected path with no session with 403, not the 401 that would follow", async () => {
    const fetchMock = forwarded();

    const response = await POST(send("metrics", CROSS_SITE, { cookies: {} }), context("metrics"));

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses before reading the body: 403, not the 413 a declared length over the cap gets", async () => {
    const fetchMock = forwarded();

    const response = await POST(
      send("metrics", { ...CROSS_SITE, [CONTENT_LENGTH]: String(1024 * 1024 + 1) }),
      context("metrics"),
    );

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a body-less cross-site POST too", async () => {
    const fetchMock = forwarded();
    const req = new NextRequest(new URL(`http://${APP_HOST}/api/proxy/metrics`), {
      method: "POST",
      headers: { host: APP_HOST, ...CROSS_SITE },
    });
    req.cookies.set(SESSION_COOKIE_NAME, "a-session");

    const response = await POST(req, context("metrics"));

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("leaves the session cookies alone when it refuses", async () => {
    forwarded();

    const response = await POST(send("metrics", CROSS_SITE), context("metrics"));

    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it.each([
    ["Sec-Fetch-Site same-origin", { "sec-fetch-site": "same-origin" }],
    ["an Origin whose host is the request's own", { origin: `http://${APP_HOST}` }],
    ["neither header, as curl and test clients send", {}],
  ])("forwards %s", async (_label, headers) => {
    const fetchMock = forwarded();

    const response = await POST(send("metrics", headers), context("metrics"));

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("forwards a cross-site GET, which changes nothing", async () => {
    const fetchMock = forwarded();

    const response = await GET(send("metrics", CROSS_SITE, { method: "GET" }), context("metrics"));

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("is logged once, with the path and the method only", async () => {
    const stdout = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    forwarded();

    try {
      await POST(
        send("metrics", { ...CROSS_SITE, origin: "https://other.test" }),
        context("metrics"),
      );

      const lines = stdout.mock.calls.map(([line]) => JSON.parse(String(line)) as object);
      expect(lines).toEqual([
        expect.objectContaining({ msg: "proxy.cross_origin", path: "metrics", method: "POST" }),
      ]);
      expect(JSON.stringify(lines)).not.toContain("other.test");
    } finally {
      stdout.mockRestore();
    }
  });
});

describe("the headers a response carries to the browser", () => {
  const SESSION = { [SESSION_COOKIE_NAME]: "valid" };
  const OTHER_ORIGIN = "https://other.example.test";

  /** The headers a CORS policy written for the backend's own origin would set. */
  const CORS_HEADERS = {
    "access-control-allow-origin": OTHER_ORIGIN,
    "access-control-allow-credentials": "true",
    "access-control-expose-headers": REQUEST_ID_HEADER,
    "access-control-max-age": "600",
  };

  const corsHeaderNames = (response: Response) =>
    [...response.headers.keys()].filter((name) => name.startsWith("access-control-"));

  const relaying = (status: number, body: string | null, headers: Record<string, string>) => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(new Response(body, { status, headers })) as unknown as typeof fetch;
  };

  it("carries none of the backend's CORS headers on a success", async () => {
    relaying(200, JSON.stringify({ status: "success", data: USER }), {
      "content-type": "application/json",
      ...CORS_HEADERS,
    });

    const response = await GET(request(PROFILE_PATH, SESSION), context("auth", "profile"));

    expect(response.status).toBe(200);
    expect(corsHeaderNames(response)).toEqual([]);
  });

  it("carries none of them on an error whose body is filtered", async () => {
    relaying(404, JSON.stringify({ status: "fail", message: "Not found" }), {
      "content-type": "application/json",
      ...CORS_HEADERS,
    });

    const response = await GET(request("metrics/missing", SESSION), context("metrics", "missing"));

    expect(response.status).toBe(404);
    expect(corsHeaderNames(response)).toEqual([]);
  });

  it("carries none of them on a relayed preflight", async () => {
    relaying(204, null, {
      ...CORS_HEADERS,
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE",
      "access-control-allow-headers": "content-type,authorization",
    });

    const response = await OPTIONS(request(LOGIN_PATH, {}, "OPTIONS"), context("auth", "login"));

    expect(response.status).toBe(204);
    expect(corsHeaderNames(response)).toEqual([]);
  });

  it("still carries the headers that are not CORS headers", async () => {
    relaying(200, JSON.stringify({ status: "success", data: USER }), {
      "content-type": "application/json",
      "content-language": "id",
      [REQUEST_ID_HEADER]: "req-1",
      ...CORS_HEADERS,
    });

    const response = await GET(request(PROFILE_PATH, SESSION), context("auth", "profile"));

    expect(response.headers.get("content-language")).toBe("id");
    expect(response.headers.get(REQUEST_ID_HEADER)).toBe("req-1");
  });

  // A page that asks for the password reads it to say how long to wait (#334).
  it("carries the backend's waiting time on a 429, beside its filtered body", async () => {
    relaying(429, JSON.stringify({ status: "fail", message: "Too many incorrect passwords." }), {
      "content-type": "application/json",
      "retry-after": "900",
    });

    const response = await POST(
      request("auth/sessions/end-others", SESSION, "POST"),
      context("auth", "sessions", "end-others"),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("900");
  });
});

describe("the caching and the content type a response declares", () => {
  const SESSION = { [SESSION_COOKIE_NAME]: "valid" };
  const NO_STORE = "private, no-store";

  const relaying = (status: number, body: string, headers: Record<string, string>) => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(new Response(body, { status, headers })) as unknown as typeof fetch;
  };

  it("marks a relayed signed-in response private and unstorable, whatever the backend said", async () => {
    relaying(200, JSON.stringify({ status: "success", data: USER }), {
      "content-type": JSON_UTF8,
      "cache-control": "public, max-age=60",
    });

    const response = await GET(request(PROFILE_PATH, SESSION), context("auth", "profile"));

    expect(response.status).toBe(200);
    expect(response.headers.get(CACHE_CONTROL)).toBe(NO_STORE);
  });

  it("marks a relayed response to a public path unstorable too", async () => {
    relaying(200, JSON.stringify({ status: "success" }), { "content-type": JSON_UTF8 });

    const response = await POST(
      request("auth/forgot-password", {}, "POST"),
      context("auth", "forgot-password"),
    );

    expect(response.headers.get(CACHE_CONTROL)).toBe(NO_STORE);
  });

  it("names the charset on a filtered error body", async () => {
    relaying(404, JSON.stringify({ status: "fail", message: "Not found" }), {
      "content-type": "application/json",
    });

    const response = await GET(request("metrics/missing", SESSION), context("metrics", "missing"));

    expect(response.status).toBe(404);
    expect(response.headers.get(CONTENT_TYPE)).toBe(JSON_UTF8);
    expect(response.headers.get(CACHE_CONTROL)).toBe(NO_STORE);
  });

  it.each([
    ["an invalid path", () => GET(request("x"), context(".."))],
    ["a protected path with no session", () => GET(request("metrics"), context("metrics"))],
    [
      "a backend it cannot reach",
      () => {
        global.fetch = jest.fn().mockRejectedValue(new TypeError(FETCH_FAILED)) as typeof fetch;
        return GET(request("metrics", SESSION), context("metrics"));
      },
    ],
    [
      "a state-changing request from another site",
      () => {
        const req = request(LOGIN_PATH, {}, "POST");
        req.headers.set("sec-fetch-site", "same-site");
        return POST(req, context("auth", "login"));
      },
    ],
  ])("names the charset and forbids storing on its own answer to %s", async (_, send) => {
    global.fetch = jest.fn() as unknown as typeof fetch;

    const response = await send();

    expect(response.headers.get(CONTENT_TYPE)).toBe(JSON_UTF8);
    expect(response.headers.get(CACHE_CONTROL)).toBe(NO_STORE);
  });
});

describe("the forwarded headers a request carries to the backend", () => {
  const sent = async (headers: Record<string, string>) => {
    const fetchMock = jest.fn().mockResolvedValue(upstream(200));
    global.fetch = fetchMock as unknown as typeof fetch;
    const req = request("metrics", { [SESSION_COOKIE_NAME]: "valid" });
    Object.entries(headers).forEach(([name, value]) => req.headers.set(name, value));

    await GET(req, context("metrics"));

    return (fetchMock.mock.calls[0][1] as RequestInit).headers as Headers;
  };

  it("passes none of the client's own, and states the protocol from the app's origin", async () => {
    const headers = await sent({
      "x-forwarded-host": "other.test",
      [FORWARDED_PROTO]: "http",
      "x-forwarded-port": "1",
      "x-forwarded-prefix": "/elsewhere",
    });

    expect(headers.has("x-forwarded-host")).toBe(false);
    expect(headers.has("x-forwarded-port")).toBe(false);
    expect(headers.has("x-forwarded-prefix")).toBe(false);
    expect(headers.get(FORWARDED_PROTO)).toBe("https");
  });

  it("states the protocol when the client sent none", async () => {
    const headers = await sent({});

    expect(headers.get(FORWARDED_PROTO)).toBe("https");
  });

  it("states http when the app's configured origin is http, whatever the client sent", async () => {
    mockAppOrigin.mockReturnValueOnce("http://localhost:3000");

    const headers = await sent({ [FORWARDED_PROTO]: "https" });

    expect(headers.get(FORWARDED_PROTO)).toBe("http");
  });

  it("states https, rather than failing the request, when the configured origin does not parse", async () => {
    mockAppOrigin.mockReturnValueOnce("https://exa mple.com");

    const headers = await sent({ [FORWARDED_PROTO]: "http" });

    expect(headers.get(FORWARDED_PROTO)).toBe("https");
  });
});
