/**
 * @jest-environment node
 */

import { cookies } from "next/headers";

import {
  BACKEND_REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from "@/constants/app";
import { startRedirectingBackend } from "@/src/test-utils/redirecting-backend";

import { POST } from "../route";

const BACKEND = "http://backend.test/api/v1";
// Only the redirect case points this at a server; every other case mocks fetch.
let mockApiBaseUrl = BACKEND;
/** Set to make `getApiBaseUrl` throw, as an unset or refused URL does in production (ADR-0068). */
let mockApiBaseUrlError: Error | undefined;

jest.mock("next/headers", () => ({ cookies: jest.fn() }));
jest.mock("@/lib/env", () => ({
  ...jest.requireActual<Record<string, unknown>>("@/lib/env"),
  getApiBaseUrl: () => {
    if (mockApiBaseUrlError) throw mockApiBaseUrlError;
    return mockApiBaseUrl;
  },
}));

const mockCookies = cookies as jest.MockedFunction<typeof cookies>;

const withCookies = (jar: Record<string, string>) => {
  mockCookies.mockResolvedValue({
    get: (name: string) => (jar[name] === undefined ? undefined : { name, value: jar[name] }),
  } as unknown as Awaited<ReturnType<typeof cookies>>);
};

const setCookies = (response: Response) =>
  Object.fromEntries(
    response.headers.getSetCookie().map((cookie) => [cookie.split("=")[0], cookie]),
  );

const LOGOUT_URL = "http://app.test/api/auth/logout";
const FORWARDED_FOR = "x-forwarded-for";
const REPORTED = "203.0.113.7";

const logoutRequest = (headers: Record<string, string> = {}) =>
  new Request(LOGOUT_URL, { method: "POST", headers });

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  mockApiBaseUrlError = undefined;
  jest.clearAllMocks();
});

describe("POST /api/auth/logout", () => {
  it("clears both cookies", async () => {
    // The bug this replaces: logout posted through the proxy, which strips
    // Set-Cookie, so nothing on this origin changed and `/login` redirected
    // back to the dashboard on the cookie that was never removed.
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: true, status: 200 }) as unknown as typeof fetch;
    withCookies({ [SESSION_COOKIE_NAME]: "access", [REFRESH_COOKIE_NAME]: "refresh" });

    const response = await POST(logoutRequest());

    const cleared = setCookies(response);
    expect(cleared[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
    expect(cleared[REFRESH_COOKIE_NAME]).toContain("Max-Age=0");
  });

  it("hands the backend the refresh cookie, which is what identifies the family to revoke", async () => {
    const spy = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = spy as unknown as typeof fetch;
    withCookies({ [SESSION_COOKIE_NAME]: "access", [REFRESH_COOKIE_NAME]: "refresh" });

    await POST(logoutRequest());

    expect(spy).toHaveBeenCalledTimes(1);
    const [url, init] = spy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BACKEND}/auth/logout`);
    expect(init.method).toBe("POST");

    const headers = new Headers(init.headers);
    expect(headers.get("cookie")).toBe(`${BACKEND_REFRESH_COOKIE_NAME}=refresh`);
    expect(headers.get("authorization")).toBe("Bearer access");
  });

  it("still clears the session when the backend is unreachable", async () => {
    // A user who asks to be logged out is logged out. Refusing to clear would
    // leave the session fully usable, which is worse than a refresh token that
    // lives until it expires.
    global.fetch = jest
      .fn()
      .mockRejectedValue(new Error("ECONNREFUSED")) as unknown as typeof fetch;
    withCookies({ [SESSION_COOKIE_NAME]: "access", [REFRESH_COOKIE_NAME]: "refresh" });

    const response = await POST(logoutRequest());

    expect(response.status).toBe(200);
    expect(setCookies(response)[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
  });

  it("still clears the session, calling nothing, when the backend URL is refused", async () => {
    mockApiBaseUrlError = new Error("[env] API_URL uses plain http to api.example.com");
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    withCookies({ [SESSION_COOKIE_NAME]: "access", [REFRESH_COOKIE_NAME]: "refresh" });

    const response = await POST(logoutRequest());

    expect(response.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    const cleared = setCookies(response);
    expect(cleared[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
    expect(cleared[REFRESH_COOKIE_NAME]).toContain("Max-Age=0");
  });

  it("still clears the session when the backend rejects the call", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 401 }) as unknown as typeof fetch;
    withCookies({ [SESSION_COOKIE_NAME]: "stale" });

    const response = await POST(logoutRequest());

    expect(response.status).toBe(200);
    expect(setCookies(response)[REFRESH_COOKIE_NAME]).toContain("Max-Age=0");
  });

  // S-23 (#269): the request carries both tokens, so a redirect is never
  // followed. The user asked to sign out, so the cookies are cleared anyway.
  it("does not follow a redirect, and still clears the session", async () => {
    const backend = await startRedirectingBackend();
    mockApiBaseUrl = backend.apiBaseUrl;
    withCookies({ [SESSION_COOKIE_NAME]: "access", [REFRESH_COOKIE_NAME]: "refresh" });
    try {
      const response = await POST(logoutRequest());

      expect(backend.requests).toEqual(["/api/v1/auth/logout"]);
      expect(backend.requests).not.toContain(backend.location);
      expect(response.status).toBe(200);
      const cleared = setCookies(response);
      expect(cleared[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
      expect(cleared[REFRESH_COOKIE_NAME]).toContain("Max-Age=0");
    } finally {
      mockApiBaseUrl = BACKEND;
      await backend.close();
    }
  });

  // D-04: the backend's lines for this sign-out carry the id on this route's.
  it("sends a minted request id upstream and logs with the same one", async () => {
    const spy = jest.fn().mockResolvedValue({ ok: false, status: 401 });
    global.fetch = spy as unknown as typeof fetch;
    withCookies({ [SESSION_COOKIE_NAME]: "access" });
    const stdout = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      await POST(logoutRequest());

      const sent = new Headers((spy.mock.calls[0] as [string, RequestInit])[1].headers).get(
        "x-request-id",
      );
      expect(sent).toMatch(/^[0-9a-f-]{36}$/);
      const lines = stdout.mock.calls.map(([line]) => JSON.parse(String(line)) as object);
      expect(lines).toEqual([
        expect.objectContaining({ msg: "auth.logout.upstream.rejected", requestId: sent }),
      ]);
    } finally {
      stdout.mockRestore();
    }
  });

  it("works with no cookies at all", async () => {
    const spy = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = spy as unknown as typeof fetch;
    withCookies({});

    const response = await POST(logoutRequest());

    expect(response.status).toBe(200);
    const headers = new Headers((spy.mock.calls[0] as [string, RequestInit])[1].headers);
    expect(headers.get("cookie")).toBeNull();
    expect(headers.get("authorization")).toBeNull();
  });

  describe("the client address it carries to the backend", () => {
    const sentForwardedFor = async (headers: Record<string, string>) => {
      const spy = jest.fn().mockResolvedValue({ ok: true, status: 200 });
      global.fetch = spy as unknown as typeof fetch;
      withCookies({ [REFRESH_COOKIE_NAME]: "refresh" });

      await POST(logoutRequest(headers));

      return new Headers((spy.mock.calls[0] as [string, RequestInit])[1].headers).get(
        FORWARDED_FOR,
      );
    };

    it("sends the address the reverse proxy reported, so sign-out counts against this user (ADR-0050)", async () => {
      expect(await sentForwardedFor({ [FORWARDED_FOR]: REPORTED })).toBe(REPORTED);
    });

    it("sends only the rightmost entry when a browser prepended its own", async () => {
      expect(await sentForwardedFor({ [FORWARDED_FOR]: `198.51.100.9, ${REPORTED}` })).toBe(
        REPORTED,
      );
    });

    it("sends no address when the rightmost entry is not an IP address", async () => {
      expect(await sentForwardedFor({ [FORWARDED_FOR]: "unknown" })).toBeNull();
    });
  });
});

describe("POST /api/auth/logout from another origin", () => {
  const signedIn = () => {
    const spy = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = spy as unknown as typeof fetch;
    withCookies({ [SESSION_COOKIE_NAME]: "access", [REFRESH_COOKIE_NAME]: "refresh" });
    return spy;
  };

  it.each([
    ["Sec-Fetch-Site cross-site", { "sec-fetch-site": "cross-site" }],
    ["Sec-Fetch-Site same-site", { "sec-fetch-site": "same-site" }],
    ["a foreign Origin", { host: "app.test", origin: "https://other.test" }],
  ])(
    "is refused on %s: 403, no call to the backend, both cookies kept",
    async (_label, headers) => {
      const spy = signedIn();

      const response = await POST(logoutRequest(headers));

      expect(response.status).toBe(403);
      expect(spy).not.toHaveBeenCalled();
      expect(response.headers.getSetCookie()).toEqual([]);
    },
  );

  it.each([
    ["Sec-Fetch-Site same-origin", { "sec-fetch-site": "same-origin" }],
    ["an Origin whose host is the request's own", { host: "app.test", origin: "http://app.test" }],
  ])("still signs out a request with %s", async (_label, headers) => {
    signedIn();

    const response = await POST(logoutRequest(headers));

    expect(response.status).toBe(200);
    expect(setCookies(response)[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
  });
});

describe("the content type POST /api/auth/logout declares", () => {
  const JSON_UTF8 = "application/json; charset=utf-8";

  it("names the charset on its answer", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: true, status: 200 }) as unknown as typeof fetch;
    withCookies({ [SESSION_COOKIE_NAME]: "access", [REFRESH_COOKIE_NAME]: "refresh" });

    const response = await POST(logoutRequest());

    expect(response.headers.get("content-type")).toBe(JSON_UTF8);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("names the charset on its refusal of another site", async () => {
    global.fetch = jest.fn() as unknown as typeof fetch;
    withCookies({});

    const response = await POST(logoutRequest({ "sec-fetch-site": "cross-site" }));

    expect(response.status).toBe(403);
    expect(response.headers.get("content-type")).toBe(JSON_UTF8);
  });
});
