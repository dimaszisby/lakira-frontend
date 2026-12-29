/**
 * @jest-environment node
 *
 * Route handlers run on the server; `next/server` and the logger both expect a
 * Node environment.
 */

import { createHmac } from "crypto";
import { NextRequest } from "next/server";

import { REFRESH_COOKIE_NAME, SESSION_COOKIE_NAME } from "@/constants/app";
import { refreshAccessToken } from "@/lib/auth-refresh";

import { GET } from "../route";

jest.mock("@/lib/auth-refresh", () => ({
  ...jest.requireActual("@/lib/auth-refresh"),
  refreshAccessToken: jest.fn(),
}));

const mockRefresh = refreshAccessToken as jest.MockedFunction<typeof refreshAccessToken>;

const b64 = (value: object) =>
  Buffer.from(JSON.stringify(value))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const makeToken = (expOffsetSeconds: number) => {
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ id: "u1", exp: now + expOffsetSeconds })}.sig`;
};

const REJECTED = { status: "rejected" } as const;
const UNAVAILABLE = { status: "unavailable" } as const;
const refreshed = (token: string, refreshToken: string | null) =>
  ({ status: "refreshed", token, refreshToken }) as const;

const DASHBOARD = "/dashboard";
const NO_STORE = "no-store";
const CACHE_CONTROL = "cache-control";
const CARRIED_COOKIE = "the-cookie";

const request = (
  returnUrl?: string,
  refreshToken = "refresh-value",
  headers: Record<string, string> = {},
) => {
  const url = new URL("http://localhost:3000/api/auth/revive");
  if (returnUrl !== undefined) url.searchParams.set("returnUrl", returnUrl);

  const req = new NextRequest(url, { headers });
  if (refreshToken) req.cookies.set(REFRESH_COOKIE_NAME, refreshToken);
  return req;
};

/** `Set-Cookie` entries by name, so expiry can be told apart from a value. */
const setCookies = (response: Response) =>
  Object.fromEntries(
    response.headers.getSetCookie().map((cookie) => [cookie.split("=")[0], cookie]),
  );

beforeEach(() => {
  mockRefresh.mockReset();
});

describe("GET /api/auth/revive", () => {
  it("revives the session and continues to where the user was going", async () => {
    const token = makeToken(900);
    mockRefresh.mockResolvedValue(refreshed(token, "rotated"));

    const response = await GET(request("/metrics/abc?tab=logs"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("/metrics/abc?tab=logs");

    const cookies = setCookies(response);
    expect(cookies[SESSION_COOKIE_NAME]).toContain(`${SESSION_COOKIE_NAME}=${token}`);
    expect(cookies[REFRESH_COOKIE_NAME]).toContain(`${REFRESH_COOKIE_NAME}=rotated`);
    // Scoped to this origin's /api, not the backend's refresh path.
    expect(cookies[REFRESH_COOKIE_NAME]).toContain("Path=/api");
  });

  it("redeems the refresh cookie the request carried", async () => {
    mockRefresh.mockResolvedValue(refreshed(makeToken(900), null));
    await GET(request(DASHBOARD, CARRIED_COOKIE));
    expect(mockRefresh).toHaveBeenCalledWith(CARRIED_COOKIE, { address: null, userAgent: null });
  });

  it("falls back to the dashboard when there is nowhere to return to", async () => {
    mockRefresh.mockResolvedValue(refreshed(makeToken(900), null));
    const response = await GET(request());
    expect(response.headers.get("location")).toBe(DASHBOARD);
  });

  it("sends a rejected session to the login form and clears both cookies", async () => {
    mockRefresh.mockResolvedValue(REJECTED);

    const response = await GET(request("/metrics"));

    expect(response.headers.get("location")).toBe("/login?returnUrl=%2Fmetrics");

    // Both, because a surviving refresh cookie can mint a new access token.
    const cookies = setCookies(response);
    expect(cookies[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
    expect(cookies[REFRESH_COOKIE_NAME]).toContain("Max-Age=0");
  });

  it("tells someone who was removed, without the address in the organization they left", async () => {
    mockRefresh.mockResolvedValue({ ...REJECTED, reason: "membership_ended" });

    const response = await GET(request("/metrics/abc"));

    expect(response.headers.get("location")).toBe("/login?membershipEnded=1");
    const cookies = setCookies(response);
    expect(cookies[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
    expect(cookies[REFRESH_COOKIE_NAME]).toContain("Max-Age=0");
  });

  // A backend that could not answer has not said the session is over (#220). A
  // redirect to the page would come straight back here through the middleware,
  // so the answer is a page with a link to try again.
  describe("when the backend cannot answer the refresh", () => {
    it("keeps both cookies", async () => {
      mockRefresh.mockResolvedValue(UNAVAILABLE);

      const response = await GET(request("/metrics"));

      expect(response.status).toBe(503);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(response.headers.get("location")).toBeNull();
    });

    it("is never cached, and says when to try again", async () => {
      mockRefresh.mockResolvedValue(UNAVAILABLE);

      const response = await GET(request("/metrics"));

      expect(response.headers.get(CACHE_CONTROL)).toBe(NO_STORE);
      expect(response.headers.get("retry-after")).toBe("5");
      expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    });

    it("links back to revival, keeping where the user was going", async () => {
      mockRefresh.mockResolvedValue(UNAVAILABLE);

      const html = await (await GET(request("/metrics?page=2&sort=name"))).text();

      expect(html).toContain(
        'href="/api/auth/revive?returnUrl=%2Fmetrics%3Fpage%3D2%26sort%3Dname"',
      );
      expect(html).not.toContain("<script");
    });

    it("offers a way out to the login form, in case the backend keeps failing", async () => {
      mockRefresh.mockResolvedValue(UNAVAILABLE);

      const html = await (await GET(request("/metrics"))).text();

      expect(html).toContain('href="/login?returnUrl=%2Fmetrics"');
    });

    it("drops an off-origin return from the link too", async () => {
      mockRefresh.mockResolvedValue(UNAVAILABLE);

      const html = await (await GET(request("//evil.test"))).text();

      expect(html).toContain('href="/api/auth/revive"');
      expect(html).toContain('href="/login"');
      expect(html).not.toContain("evil.test");
    });
  });

  // A request that carried no refresh cookie has had nothing tested, so it ends nothing: it goes
  // to the login form with both cookies as they were (ADR-0056). `/login` reads an unusable
  // access token as no session, so this cannot loop.
  it("sends a request with no refresh cookie to the login form and clears nothing", async () => {
    mockRefresh.mockResolvedValue(REJECTED);

    const response = await GET(request(DASHBOARD, ""));

    expect(mockRefresh).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe("/login?returnUrl=%2Fdashboard");
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(response.headers.get(CACHE_CONTROL)).toBe(NO_STORE);
  });

  /**
   * The middleware sends any unusable token here, so handing back a token that
   * is itself unusable would bounce straight back — and each hop would rotate
   * the family again. Treating it as a failed revival is what terminates the
   * redirect: every exit is a usable session or `/login`, which is not gated.
   */
  it("does not hand back a token that is already expired", async () => {
    mockRefresh.mockResolvedValue(refreshed(makeToken(-60), "rotated"));

    const response = await GET(request(DASHBOARD));

    expect(response.headers.get("location")).toContain("/login");
    expect(setCookies(response)[SESSION_COOKIE_NAME]).toContain("Max-Age=0");
  });

  it("refuses to redirect off-origin", async () => {
    mockRefresh.mockResolvedValue(refreshed(makeToken(900), null));
    const response = await GET(request("//evil.test/phish"));
    expect(response.headers.get("location")).toBe(DASHBOARD);
  });

  // A header value cannot hold a character above U+00FF or a line break. Failing on one would come
  // after the refresh token rotated, losing the new cookie and revoking the family on next use.
  it.each([
    ["a non-ASCII character", "/caf\u00e9", "/caf%C3%A9"],
    ["a line break", `/a${String.fromCharCode(10)}b`, "/ab"],
  ])(
    "still delivers the rotated session when the return path holds %s",
    async (_, path, location) => {
      mockRefresh.mockResolvedValue(refreshed(makeToken(900), "rotated"));

      const response = await GET(request(path));

      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(location);
      expect(setCookies(response)[REFRESH_COOKIE_NAME]).toContain(`${REFRESH_COOKIE_NAME}=rotated`);
    },
  );

  // A dot segment resolves to `//evil.test` only once parsed, and this route keeps the parsed
  // path, so a check of the raw string let it off-site (#226).
  it.each(["/\\evil.test/phish", "/.//evil.test/phish", "/a/..//evil.test/phish"])(
    "stays on this origin when the return path %j parses to another host",
    async (returnUrl) => {
      mockRefresh.mockResolvedValue(refreshed(makeToken(900), null));

      const response = await GET(request(returnUrl));
      const location = response.headers.get("location") ?? "";

      expect(location).toMatch(/^\/(?![/\\])/);
      expect(location).not.toContain("evil.test");
    },
  );

  it("refuses an off-origin return even when the revival fails", async () => {
    mockRefresh.mockResolvedValue(REJECTED);
    const response = await GET(request("https://evil.test/phish"));
    expect(response.headers.get("location")).toBe("/login");
  });

  it("is never cached", async () => {
    mockRefresh.mockResolvedValue(refreshed(makeToken(900), null));
    const response = await GET(request(DASHBOARD));
    expect(response.headers.get(CACHE_CONTROL)).toBe(NO_STORE);
  });

  it("tells the refresh the browser's address and name (ADR-0050, ADR-0075)", async () => {
    mockRefresh.mockResolvedValue(refreshed(makeToken(900), null));
    await GET(
      request(DASHBOARD, CARRIED_COOKIE, {
        "x-forwarded-for": "198.51.100.9, 203.0.113.7",
        "user-agent": "Firefox/140.0",
      }),
    );

    expect(mockRefresh).toHaveBeenCalledWith(CARRIED_COOKIE, {
      address: "203.0.113.7",
      userAgent: "Firefox/140.0",
    });
  });

  // In the production image `request.url` is the bind address, whatever the proxy sent (#218).
  describe("behind a reverse proxy", () => {
    const proxied = () => {
      const req = new NextRequest("http://0.0.0.0:3000/api/auth/revive?returnUrl=%2Fdashboard", {
        headers: {
          host: "app.example.com",
          "x-forwarded-host": "app.example.com",
          "x-forwarded-proto": "https",
        },
      });
      req.cookies.set(REFRESH_COOKIE_NAME, CARRIED_COOKIE);
      return req;
    };

    it.each([
      ["a failed revival", REJECTED, "/login?returnUrl=%2Fdashboard"],
      ["a successful revival", refreshed(makeToken(900), null), DASHBOARD],
    ])("answers %s with a relative location, not the bind address", async (_, result, path) => {
      mockRefresh.mockResolvedValue(result);

      const response = await GET(proxied());

      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(path);
    });
  });
});

describe("the log context of a revival (kit security-logging)", () => {
  const KEY = "k".repeat(32);
  const ORIGINAL_KEY = process.env.LOG_ACTOR_KEY;

  afterEach(() => {
    if (ORIGINAL_KEY === undefined) delete process.env.LOG_ACTOR_KEY;
    else process.env.LOG_ACTOR_KEY = ORIGINAL_KEY;
  });

  // An expired access token still names its user, which is what an
  // investigation of a revival needs; the key is read per call.
  it("names the expired session's actor and a minted request id", async () => {
    process.env.LOG_ACTOR_KEY = KEY;
    mockRefresh.mockResolvedValue(refreshed(makeToken(900), "rotated"));
    const req = request(DASHBOARD);
    req.cookies.set(SESSION_COOKIE_NAME, makeToken(-60));
    const stdout = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    let lines: object[];
    try {
      await GET(req);
      lines = stdout.mock.calls.map(([line]) => JSON.parse(String(line)) as object);
    } finally {
      stdout.mockRestore();
    }

    expect(lines).toEqual([
      expect.objectContaining({
        msg: "auth.revive.succeeded",
        actor: createHmac("sha256", KEY).update("u1").digest("hex").slice(0, 16),
        requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
      }),
    ]);
  });
});
