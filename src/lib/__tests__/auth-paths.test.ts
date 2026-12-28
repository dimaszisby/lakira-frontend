import { readFileSync } from "node:fs";
import path from "node:path";

import { BACKEND_REFRESH_COOKIE_NAME } from "@/constants/app";
import { readContract } from "@/src/test-utils/openapi-contract";

import {
  buildUpstreamUrl,
  isProtectedAppPath,
  isPublicApiPath,
  isTokenIssuingApiPath,
  PROTECTED_APP_PATHS,
  PROXY_MATCHER,
  PUBLIC_API_PATHS,
  REFRESH_COOKIE_API_PATHS,
  takesRefreshCookie,
  TOKEN_ISSUING_API_PATHS,
} from "../auth-paths";

describe("isProtectedAppPath", () => {
  it.each(["/dashboard", "/metrics", "/metric-categories", "/account"])(
    "protects %s exactly",
    (path) => {
      expect(isProtectedAppPath(path)).toBe(true);
    },
  );

  it.each([
    "/dashboard/overview",
    "/metrics/abc-123",
    "/metrics/abc-123/logs",
    "/metric-categories/new",
    "/account/settings",
  ])("protects the nested path %s", (path) => {
    expect(isProtectedAppPath(path)).toBe(true);
  });

  it.each(["/", "/login", "/register"])("leaves the public path %s open", (path) => {
    expect(isProtectedAppPath(path)).toBe(false);
  });

  it("does not protect a path that merely starts with the same characters", () => {
    // A prefix match on "/account" would wrongly gate "/accounts-payable".
    expect(isProtectedAppPath("/accounts-payable")).toBe(false);
    expect(isProtectedAppPath("/metrics-archive")).toBe(false);
  });
});

describe("the proxy matcher", () => {
  // Next.js requires config.matcher to be statically analysable, so it cannot
  // import PROXY_MATCHER — a computed value fails the build with "matcher needs
  // to be a static string or array of static strings". This test is what keeps
  // the literal honest instead.
  //
  // The matcher is read as source text rather than imported: importing
  // src/proxy.ts pulls in next/server, which needs web globals the jsdom test
  // environment does not provide.
  //
  // The path matters as much as the contents. Next 16 renamed the `middleware`
  // convention to `proxy` and wants the file beside `app` — `src/` here. This
  // file was at the repository root under the old name, so the gate never ran
  // at all; `readFileSync` throwing is what would catch a move back.
  const readMatcherFromSource = (): string[] => {
    const source = readFileSync(path.join(process.cwd(), "src", "proxy.ts"), "utf8");
    const block = /matcher:\s*\[([^\]]*)\]/.exec(source);
    if (!block) throw new Error("could not find config.matcher in src/proxy.ts");
    return [...block[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  };

  // How Next applies a regex matcher: anchored to the whole path.
  const matches = (pathname: string) => new RegExp(`^${PROXY_MATCHER}$`).test(pathname);

  it("is the one pattern PROXY_MATCHER names", () => {
    expect(readMatcherFromSource()).toEqual([PROXY_MATCHER]);
  });

  // The matcher used to list the protected sections one by one, and this test
  // compared the two lists. It is a single wide pattern now (ADR-0026), so what
  // has to hold is that no protected path falls outside it: a section the
  // matcher skipped would be gated by nothing but the layout's fallback.
  it.each(PROTECTED_APP_PATHS.flatMap((section) => [[section], [`${section}/some/deeper/page`]]))(
    "runs the gate on %s",
    (pathname) => {
      expect(matches(pathname)).toBe(true);
    },
  );

  it.each([
    ["/"],
    ["/login"],
    ["/register"],
    ["/forgot-password"],
    ["/no-such-page"],
    // Look-alikes of the excluded prefixes. A lookahead without a segment
    // boundary skipped these, and a page there got no policy at all.
    ["/apiary"],
    ["/api-docs"],
    ["/api.html"],
    ["/_next/staticfoo"],
    ["/_next/images"],
    ["/_nextish"],
  ])("runs on the public page %s, which needs a nonce too", (pathname) => {
    expect(matches(pathname)).toBe(true);
  });

  it.each([
    ["/api"],
    ["/api/proxy/metrics"],
    ["/api/auth/logout"],
    ["/_next/static/chunks/app.js"],
    ["/_next/image"],
  ])("leaves %s alone", (pathname) => {
    expect(matches(pathname)).toBe(false);
  });
});

describe("isPublicApiPath", () => {
  const AUTH_PREFIX_NOTE = "secured despite the auth prefix";

  it.each([
    ["auth", "login"],
    ["auth", "register"],
    ["auth", "logout"],
    ["auth", "refresh"],
    ["auth", "forgot-password"],
    ["auth", "reset-password"],
    ["auth", "verify-email"],
    ["auth", "confirm-email-change"],
  ])("allows %s/%s without a token", (...segments) => {
    expect(isPublicApiPath(segments)).toBe(true);
  });

  // Regression cover for the finding this inversion closes: these proxied
  // unauthenticated under the old protected-segment allowlist, and the OpenAPI
  // contract marks every one of them as secured.
  it.each([
    [["analytics", "dashboard"], "analytics was exposed by the old allowlist"],
    [["analytics", "metrics", "m-1"], "nested analytics likewise"],
    [["admin", "_ping"], "admin was exposed by the old allowlist"],
    [["organizations", "org-1", "members"], "the whole multi-tenancy surface"],
    [["memberships", "m-1"], "likewise"],
    [["invites", "accept"], "likewise"],
    [["metrics"], "already protected before, still protected"],
    [["auth", "profile"], AUTH_PREFIX_NOTE],
    [["auth", "switch-org"], AUTH_PREFIX_NOTE],
    [["auth", "leave-org"], AUTH_PREFIX_NOTE],
    [["auth", "resend-verification"], AUTH_PREFIX_NOTE],
    [["auth", "change-email"], AUTH_PREFIX_NOTE],
  ])("requires a token for %s — %s", (segments) => {
    expect(isPublicApiPath(segments)).toBe(false);
  });

  it("matches whole paths, not prefixes", () => {
    // A prefix match on "auth" would expose auth/profile and auth/switch-org.
    expect(isPublicApiPath(["auth"])).toBe(false);
    expect(isPublicApiPath(["auth", "login", "extra"])).toBe(false);
  });

  it("is case-insensitive", () => {
    expect(isPublicApiPath(["Auth", "Login"])).toBe(true);
  });

  it("treats an empty path as protected", () => {
    expect(isPublicApiPath([])).toBe(false);
  });

  it("lists only auth entry points as public", () => {
    // Every public path must be under auth/. If this fails, something outside
    // the authentication entry points was made reachable without a session.
    for (const path of PUBLIC_API_PATHS) {
      expect(path.startsWith("auth/")).toBe(true);
    }
  });
});

describe("buildUpstreamUrl", () => {
  const ORIGIN = "http://backend.test";
  const BASE = `${ORIGIN}/api/v1`;

  it.each([
    [["metrics"], "http://backend.test/api/v1/metrics"],
    [["auth", "login"], "http://backend.test/api/v1/auth/login"],
    [["metric-settings", "42", "achieve"], "http://backend.test/api/v1/metric-settings/42/achieve"],
    [["admin", "_ping"], "http://backend.test/api/v1/admin/_ping"],
    // A dot inside a name is an ordinary character; only a whole-segment dot is special.
    [["files", "report.v2.csv"], "http://backend.test/api/v1/files/report.v2.csv"],
    [["...", "x"], "http://backend.test/api/v1/.../x"],
  ])("builds %j under the base", (segments, expected) => {
    expect(String(buildUpstreamUrl(BASE, segments))).toBe(expected);
  });

  it.each([
    [["../../health"]],
    [[".."]],
    [["metrics", "..", "..", "health"]],
    [["."]],
    [["metrics", ""]],
    [["a/b"]],
    [["..\\..\\health"]],
    [["a\\b"]],
  ])("refuses %j", (segments) => {
    expect(buildUpstreamUrl(BASE, segments)).toBeNull();
  });

  it.each([
    [["%2e%2e", "health"], "/api/v1/%252e%252e/health"],
    [["%2E%2E%2Fhealth"], "/api/v1/%252E%252E%252Fhealth"],
    [["metrics?admin=1"], "/api/v1/metrics%3Fadmin%3D1"],
    [["metrics#frag"], "/api/v1/metrics%23frag"],
    [["a b"], "/api/v1/a%20b"],
    [["@evil.test"], "/api/v1/%40evil.test"],
  ])("keeps %j as one opaque component", (segments, pathname) => {
    const url = buildUpstreamUrl(BASE, segments);
    expect(url?.origin).toBe(ORIGIN);
    expect(url?.pathname).toBe(pathname);
    expect(url?.search).toBe("");
    expect(url?.hash).toBe("");
  });

  it("refuses a segment that cannot be encoded instead of throwing", () => {
    // A lone surrogate, built at runtime so no unpaired code unit sits in this file.
    const loneSurrogate = String.fromCharCode(0xd800);
    expect(buildUpstreamUrl(BASE, ["metrics", loneSurrogate])).toBeNull();
  });

  it.each([
    ["a two-dot leader", String.fromCodePoint(0x2025), "/api/v1/%E2%80%A5/health"],
    [
      "fullwidth full stops",
      String.fromCodePoint(0xff0e, 0xff0e),
      "/api/v1/%EF%BC%8E%EF%BC%8E/health",
    ],
    ["a tab", String.fromCharCode(9), "/api/v1/%09/health"],
  ])("does not let %s act as a dot segment", (_label, segment, pathname) => {
    expect(buildUpstreamUrl(BASE, [segment, "health"])?.pathname).toBe(pathname);
  });

  it.each([
    ["a port", `${ORIGIN}:8001/api/v1`, `${ORIGIN}:8001/api/v1/metrics`],
    ["a query", `${BASE}?debug=1`, `${BASE}/metrics`],
    ["a fragment", `${BASE}#top`, `${BASE}/metrics`],
  ])("builds under a base that has %s", (_label, base, expected) => {
    expect(String(buildUpstreamUrl(base, ["metrics"]))).toBe(expected);
  });

  it("gives the same result whether or not the base ends in a slash", () => {
    expect(String(buildUpstreamUrl(`${BASE}/`, ["metrics"]))).toBe(`${BASE}/metrics`);
  });

  it("works when the API is served from the origin root", () => {
    expect(String(buildUpstreamUrl(ORIGIN, ["metrics"]))).toBe(`${ORIGIN}/metrics`);
    expect(buildUpstreamUrl(ORIGIN, ["..", "x"])).toBeNull();
  });

  it("builds the base itself for an empty path", () => {
    expect(String(buildUpstreamUrl(BASE, []))).toBe(`${BASE}/`);
  });
});

describe("isTokenIssuingApiPath", () => {
  it.each([
    [["auth", "login"]],
    [["auth", "register"]],
    [["auth", "switch-org"]],
    [["auth", "leave-org"]],
    [["auth", "refresh"]],
  ])("is true for %j", (segments) => {
    expect(isTokenIssuingApiPath(segments)).toBe(true);
  });

  it.each([
    [["auth", "profile"]],
    [["auth", "logout"]],
    [["auth"]],
    [["auth", "login", "extra"]],
    [["metrics"]],
    [[]],
  ])("is false for %j", (segments) => {
    expect(isTokenIssuingApiPath(segments)).toBe(false);
  });

  it("is case-insensitive, like the public-path match", () => {
    expect(isTokenIssuingApiPath(["Auth", "Login"])).toBe(true);
  });
});

describe("PUBLIC_API_PATHS matches the contract", () => {
  // The proxy forwards these paths with no session (deny by default for the
  // rest). A path listed here that the contract secures is an authenticated
  // operation proxied without a token; one the contract leaves open and this
  // list omits is a sign-in step that answers 401. Until 2026-10-07 the only
  // check was that each entry began with `auth/`.
  type Requirement = Record<string, unknown>;
  type Operation = { responses?: unknown; security?: Requirement[] };
  type Contract = { security?: Requirement[]; paths: Record<string, Record<string, Operation>> };

  const contract = readContract<Contract>();

  /** An empty requirement object means "no credential needed", as does an empty list. */
  const isUnsecured = (operation: Operation): boolean => {
    const security = operation.security ?? contract.security ?? [];
    return security.length === 0 || security.some((item) => Object.keys(item).length === 0);
  };

  /** `METHOD path`, path without its leading slash, split by whether a credential is required. */
  const operationsBySecurity = () => {
    const unsecured: string[] = [];
    const secured: string[] = [];
    for (const [apiPath, operations] of Object.entries(contract.paths)) {
      for (const [method, operation] of Object.entries(operations)) {
        // A path item also holds `parameters` and the like; an operation has responses.
        if (!operation.responses) continue;
        const name = `${method.toUpperCase()} ${apiPath.replace(/^\//, "")}`;
        (isUnsecured(operation) ? unsecured : secured).push(name);
      }
    }
    return { unsecured: unsecured.sort(), secured: secured.sort() };
  };

  const pathOf = (operation: string) => operation.slice(operation.indexOf(" ") + 1);

  it("finds both secured and unsecured operations in the contract", () => {
    // If the walk stopped telling them apart, the comparisons below would pass
    // or fail for the wrong reason.
    const { unsecured, secured } = operationsBySecurity();
    expect(unsecured.length).toBeGreaterThan(0);
    expect(secured.length).toBeGreaterThan(0);
  });

  /**
   * Unsecured in the contract, and still not forwarded without a session. The
   * backend's liveness and readiness probes (backend #215) are for the platform,
   * not sign-in steps: nothing in the browser calls them, and `ready` checks
   * Postgres and Redis on each request. Decided 2026-10-23. Any other unsecured
   * path still fails below until it joins `PUBLIC_API_PATHS` or this list, with
   * its reason.
   */
  const UNSECURED_NOT_PROXIED = new Set(["health", "ready"]);

  const unsecuredPaths = () => [...new Set(operationsBySecurity().unsecured.map(pathOf))].sort();

  it("lists exactly the paths the contract leaves unsecured, apart from the probes", () => {
    const expected = unsecuredPaths().filter((path) => !UNSECURED_NOT_PROXIED.has(path));
    expect([...PUBLIC_API_PATHS].sort()).toEqual(expected);
  });

  it("excludes only paths the contract still leaves unsecured", () => {
    // A probe the backend secures, renames or removes leaves a stale exclusion.
    expect([...UNSECURED_NOT_PROXIED].filter((path) => !unsecuredPaths().includes(path))).toEqual(
      [],
    );
  });

  it("lists no path that also has a secured method", () => {
    // `isPublicApiPath` matches the path alone. A path with an open POST and a
    // secured GET would have its GET forwarded with no session.
    const securedOnPublicPaths = operationsBySecurity().secured.filter((operation) =>
      PUBLIC_API_PATHS.has(pathOf(operation)),
    );
    expect(securedOnPublicPaths).toEqual([]);
  });
});

describe("TOKEN_ISSUING_API_PATHS stays complete", () => {
  // The proxy strips the access token from these responses and stores it as the
  // httpOnly session cookie (ADR-0025). An operation that returns a token and is
  // not listed would hand that token to browser JavaScript, and nothing else
  // would notice. So the list is checked against the contract itself.
  type Schema = {
    $ref?: string;
    properties?: Record<string, Schema>;
    allOf?: Schema[];
    oneOf?: Schema[];
    anyOf?: Schema[];
    items?: Schema;
  };
  type Operation = {
    responses?: Record<string, { content?: Record<string, { schema?: Schema }> }>;
  };
  type Contract = { paths: Record<string, Record<string, Operation>> };

  const contract = readContract<Contract>();

  const resolve = (schema: Schema): Schema => {
    let current = schema;
    while (current.$ref) {
      current = current.$ref
        .split("/")
        .slice(1)
        .reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], contract) as Schema;
    }
    return current;
  };

  const hasTokenProperty = (schema: Schema | undefined, depth = 0): boolean => {
    if (!schema || depth > 8) return false;
    const resolved = resolve(schema);
    if (resolved.properties) {
      if ("token" in resolved.properties) return true;
      if (Object.values(resolved.properties).some((child) => hasTokenProperty(child, depth + 1))) {
        return true;
      }
    }
    const branches = [
      ...(resolved.allOf ?? []),
      ...(resolved.oneOf ?? []),
      ...(resolved.anyOf ?? []),
    ];
    if (resolved.items) branches.push(resolved.items);
    return branches.some((child) => hasTokenProperty(child, depth + 1));
  };

  /** `METHOD path` for every operation whose success body declares a `token`. */
  const tokenReturningOperations = (): string[] => {
    const found: string[] = [];
    for (const [apiPath, operations] of Object.entries(contract.paths)) {
      for (const [method, operation] of Object.entries(operations)) {
        const successes = Object.entries(operation.responses ?? {}).filter(([status]) =>
          status.startsWith("2"),
        );
        const returnsToken = successes.some(([, response]) =>
          Object.values(response.content ?? {}).some((media) => hasTokenProperty(media.schema)),
        );
        if (returnsToken) found.push(`${method.toUpperCase()} ${apiPath}`);
      }
    }
    return found.sort();
  };

  it("finds the token-returning operations in the contract", () => {
    // If this is ever empty the walk has stopped seeing the contract, and the
    // comparison below would pass for the wrong reason.
    expect(tokenReturningOperations().length).toBeGreaterThan(0);
  });

  it("lists every operation whose success response carries a token", () => {
    const listed = [...TOKEN_ISSUING_API_PATHS].map((apiPath) => `POST /${apiPath}`).sort();
    expect(tokenReturningOperations()).toEqual(listed);
  });
});

describe("REFRESH_COOKIE_API_PATHS stays complete", () => {
  // The browser's Cookie header never reaches the backend, so an operation that
  // takes the refresh cookie gets it only from the proxy's list or from a route
  // of this app's own (ADR-0066). One the contract adds and neither sends it to
  // answers 401, as switch-org did after lakira-backend #428.
  type Parameter = { $ref?: string; in?: string; name?: string };
  type Operation = { responses?: unknown; parameters?: Parameter[] };
  type Contract = { paths: Record<string, Record<string, Operation>> };

  const contract = readContract<Contract>();

  /** A parameter given by `$ref`, followed into `components`. */
  const resolve = (parameter: Parameter): Parameter =>
    parameter.$ref
      ? (parameter.$ref
          .split("/")
          .slice(1)
          .reduce<unknown>(
            (node, key) => (node as Record<string, unknown>)[key],
            contract,
          ) as Parameter)
      : parameter;

  /** Called by this app's own server code, never through the proxy. */
  const SENT_BY_OWN_ROUTE = new Set([
    // `src/lib/auth-refresh.ts`, which coalesces refreshes.
    "auth/refresh",
    // `src/app/api/auth/logout/route.ts`.
    "auth/logout",
  ]);

  /** The path, without its leading slash, of every operation with the refresh cookie parameter. */
  const refreshCookieOperations = (): string[] => {
    const found = new Set<string>();
    for (const [apiPath, operations] of Object.entries(contract.paths)) {
      // A path item's own `parameters` apply to every operation under it.
      const shared = (operations as { parameters?: Parameter[] }).parameters ?? [];
      for (const operation of Object.values(operations)) {
        if (!operation.responses) continue;
        const takesIt = [...shared, ...(operation.parameters ?? [])]
          .map(resolve)
          .some(
            (parameter) =>
              parameter.in === "cookie" && parameter.name === BACKEND_REFRESH_COOKIE_NAME,
          );
        if (takesIt) found.add(apiPath.replace(/^\//, ""));
      }
    }
    return [...found].sort();
  };

  it("finds the operations that take the refresh cookie in the contract", () => {
    // If this is ever empty the walk has stopped seeing the contract, and the
    // comparison below would pass for the wrong reason.
    expect(refreshCookieOperations()).toContain("auth/switch-org");
  });

  it("sends it to every such operation the app's own routes do not call", () => {
    const listed = [...REFRESH_COOKIE_API_PATHS, ...SENT_BY_OWN_ROUTE].sort();
    expect(refreshCookieOperations()).toEqual(listed);
  });

  it("matches the path exactly, whatever its case", () => {
    const switchOrg = "auth/switch-org".split("/");
    expect(takesRefreshCookie(switchOrg)).toBe(true);
    expect(takesRefreshCookie(["Auth", "Switch-Org"])).toBe(true);
    expect(takesRefreshCookie(["auth", "profile"])).toBe(false);
    expect(takesRefreshCookie([...switchOrg, "x"])).toBe(false);
    // Ending one session names it by id and reads no cookie, though the two beside it do.
    expect(takesRefreshCookie(["auth", "sessions", "some-id", "end"])).toBe(false);
  });
});
