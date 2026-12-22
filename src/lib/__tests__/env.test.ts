/**
 * Coverage for the environment helpers extracted in Phase 3.
 *
 * `resolveAppOrigin` previously lived unexported and untested inside
 * `src/services/api/api.ts`. These tests pin its candidate order before that
 * logic moved, so the extraction is verifiable rather than assumed.
 *
 * The module reads `process.env` at import time, so each test re-imports it
 * under `jest.isolateModules` with a mutated environment.
 */

import type * as EnvModuleNamespace from "../env";

const ORIGINAL_ENV = process.env;

/** Hoisted so the repeated fixtures stay single-sourced. */
const EXAMPLE_ORIGIN = "https://example.com";
const LOCALHOST_ORIGIN = "http://localhost:3000";
const APP_ORIGIN = "https://app.example.com";
const SITE_ORIGIN = "https://site.example.com";
const API_URL_FIXTURE = "https://api.example.com/api/v1";
const PUBLIC_API_URL_FIXTURE = "https://public.example.com/api/v1";

type EnvModule = typeof EnvModuleNamespace;

const loadEnv = (overrides: Record<string, string | undefined>): EnvModule => {
  process.env = { ...ORIGINAL_ENV, ...overrides } as NodeJS.ProcessEnv;
  let mod!: EnvModule;
  jest.isolateModules(() => {
    mod = require("../env") as EnvModule;
  });
  return mod;
};

afterEach(() => {
  process.env = ORIGINAL_ENV;
});

describe("normalizeOriginCandidate", () => {
  const { normalizeOriginCandidate } = loadEnv({});

  it("returns null for empty, blank, and missing values", () => {
    expect(normalizeOriginCandidate(undefined)).toBeNull();
    expect(normalizeOriginCandidate(null)).toBeNull();
    expect(normalizeOriginCandidate("")).toBeNull();
    expect(normalizeOriginCandidate("   ")).toBeNull();
  });

  it("preserves an explicit scheme", () => {
    expect(normalizeOriginCandidate(LOCALHOST_ORIGIN)).toBe(LOCALHOST_ORIGIN);
    expect(normalizeOriginCandidate(EXAMPLE_ORIGIN)).toBe(EXAMPLE_ORIGIN);
  });

  it("assumes https for a bare host, which is how Vercel injects VERCEL_URL", () => {
    expect(normalizeOriginCandidate("my-app.vercel.app")).toBe("https://my-app.vercel.app");
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeOriginCandidate(`  ${EXAMPLE_ORIGIN}  `)).toBe(EXAMPLE_ORIGIN);
  });
});

describe("resolveAppOrigin candidate order", () => {
  it("prefers NEXT_PUBLIC_APP_URL above every other candidate", () => {
    const { resolveAppOrigin } = loadEnv({
      NEXT_PUBLIC_APP_URL: APP_ORIGIN,
      NEXT_PUBLIC_SITE_URL: SITE_ORIGIN,
      NEXT_PUBLIC_VERCEL_URL: "vercel.example.com",
      VERCEL_URL: "raw.example.com",
    });
    expect(resolveAppOrigin()).toBe(APP_ORIGIN);
  });

  it("falls back to NEXT_PUBLIC_SITE_URL", () => {
    const { resolveAppOrigin } = loadEnv({
      NEXT_PUBLIC_APP_URL: undefined,
      NEXT_PUBLIC_SITE_URL: SITE_ORIGIN,
      NEXT_PUBLIC_VERCEL_URL: "vercel.example.com",
    });
    expect(resolveAppOrigin()).toBe(SITE_ORIGIN);
  });

  it("falls back to NEXT_PUBLIC_VERCEL_URL, adding the scheme", () => {
    const { resolveAppOrigin } = loadEnv({
      NEXT_PUBLIC_APP_URL: undefined,
      NEXT_PUBLIC_SITE_URL: undefined,
      NEXT_PUBLIC_VERCEL_URL: "preview.vercel.app",
      VERCEL_URL: "raw.example.com",
    });
    expect(resolveAppOrigin()).toBe("https://preview.vercel.app");
  });

  it("falls back to the server-injected VERCEL_URL", () => {
    const { resolveAppOrigin } = loadEnv({
      NEXT_PUBLIC_APP_URL: undefined,
      NEXT_PUBLIC_SITE_URL: undefined,
      NEXT_PUBLIC_VERCEL_URL: undefined,
      VERCEL_URL: "raw.vercel.app",
    });
    expect(resolveAppOrigin()).toBe("https://raw.vercel.app");
  });

  it("falls back to HOST and PORT when nothing is configured", () => {
    const { resolveAppOrigin } = loadEnv({
      NEXT_PUBLIC_APP_URL: undefined,
      NEXT_PUBLIC_SITE_URL: undefined,
      NEXT_PUBLIC_VERCEL_URL: undefined,
      VERCEL_URL: undefined,
      HOST: "127.0.0.1",
      PORT: "4321",
      NODE_ENV: "development",
    });
    expect(resolveAppOrigin()).toBe("http://127.0.0.1:4321");
  });

  it("defaults to localhost:3000 with no HOST or PORT", () => {
    const { resolveAppOrigin } = loadEnv({
      NEXT_PUBLIC_APP_URL: undefined,
      NEXT_PUBLIC_SITE_URL: undefined,
      NEXT_PUBLIC_VERCEL_URL: undefined,
      VERCEL_URL: undefined,
      HOST: undefined,
      PORT: undefined,
      NODE_ENV: "development",
    });
    expect(resolveAppOrigin()).toBe(LOCALHOST_ORIGIN);
  });

  it("strips a trailing slash so callers can concatenate a path", () => {
    const { resolveAppOrigin } = loadEnv({ NEXT_PUBLIC_APP_URL: `${EXAMPLE_ORIGIN}/` });
    expect(resolveAppOrigin()).toBe(EXAMPLE_ORIGIN);
  });
});

describe("resolveSelfOrigin", () => {
  it("is this server on loopback, whatever the public origin (ADR-0050)", () => {
    const { resolveSelfOrigin } = loadEnv({ NEXT_PUBLIC_APP_URL: APP_ORIGIN, PORT: "4321" });
    expect(resolveSelfOrigin()).toBe("http://127.0.0.1:4321");
  });

  it("defaults to port 3000", () => {
    const { resolveSelfOrigin } = loadEnv({ PORT: undefined });
    expect(resolveSelfOrigin()).toBe("http://127.0.0.1:3000");
  });
});

describe("getLogActorKey", () => {
  it("is the key when it has at least 32 characters, trimmed", () => {
    const key = "k".repeat(32);
    expect(loadEnv({ LOG_ACTOR_KEY: ` ${key} ` }).getLogActorKey()).toBe(key);
  });

  // A short key is treated as none, so lines carry no actor instead of one
  // computed under a key that is easy to guess.
  it.each([
    ["unset", undefined],
    ["empty", ""],
    ["31 characters", "k".repeat(31)],
  ])("is undefined when %s", (_case, value) => {
    expect(loadEnv({ LOG_ACTOR_KEY: value }).getLogActorKey()).toBeUndefined();
  });
});

describe("getApiBaseUrl", () => {
  it("prefers the server-only API_URL", () => {
    const { getApiBaseUrl } = loadEnv({
      API_URL: API_URL_FIXTURE,
      NEXT_PUBLIC_API_BASE_URL: PUBLIC_API_URL_FIXTURE,
    });
    expect(getApiBaseUrl()).toBe(API_URL_FIXTURE);
  });

  it("falls back to NEXT_PUBLIC_API_BASE_URL", () => {
    const { getApiBaseUrl } = loadEnv({
      API_URL: undefined,
      NEXT_PUBLIC_API_BASE_URL: PUBLIC_API_URL_FIXTURE,
    });
    expect(getApiBaseUrl()).toBe(PUBLIC_API_URL_FIXTURE);
  });

  it("uses the documented port 8001 dev default, not the retired 4000", () => {
    const { getApiBaseUrl, DEV_API_BASE_URL } = loadEnv({
      API_URL: undefined,
      NEXT_PUBLIC_API_BASE_URL: undefined,
      NODE_ENV: "development",
    });
    expect(getApiBaseUrl()).toBe(DEV_API_BASE_URL);
    expect(getApiBaseUrl()).toContain(":8001");
    expect(getApiBaseUrl()).not.toContain(":4000");
  });

  it("throws in production rather than interpolating undefined into a URL", () => {
    const { getApiBaseUrl } = loadEnv({
      API_URL: undefined,
      NEXT_PUBLIC_API_BASE_URL: undefined,
      NODE_ENV: "production",
    });
    expect(() => getApiBaseUrl()).toThrow(/API_URL is not set/);
  });

  it("strips a trailing slash so callers can append a path", () => {
    const { getApiBaseUrl } = loadEnv({ API_URL: `${API_URL_FIXTURE}/` });
    expect(getApiBaseUrl()).toBe(API_URL_FIXTURE);
  });

  // ADR-0068: in production the hop to the backend uses TLS unless the backend
  // is on a private host.
  describe("the transport rule in production", () => {
    const inProduction = (apiUrl: string) =>
      loadEnv({ API_URL: apiUrl, NEXT_PUBLIC_API_BASE_URL: undefined, NODE_ENV: "production" });

    it("accepts https to a public host", () => {
      expect(inProduction(API_URL_FIXTURE).getApiBaseUrl()).toBe(API_URL_FIXTURE);
    });

    it.each([
      "http://localhost:8001/api/v1",
      "http://app.localhost:8001",
      "http://127.0.0.1:8001",
      "http://[::1]:8001",
      "http://10.1.2.3",
      "http://172.16.0.1",
      "http://172.31.255.1",
      "http://192.168.1.1",
      "http://[fd00::1]",
      "http://backend:5000/api/v1",
      "http://host.docker.internal:8001/api/v1",
      "http://LOCALHOST:8001",
      "http://127.1",
      "http://backend.:5000",
      "http://localhost.:8001",
    ])("accepts http to the private host of %s", (url) => {
      expect(inProduction(url).getApiBaseUrl()).toBe(url);
    });

    it.each([
      "http://api.example.com/api/v1",
      "http://172.32.0.1",
      "http://172.15.0.1",
      "http://8.8.8.8",
      "http://backend.example",
      "http://[2001:db8::1]",
      "http://[fc0::1]",
      "http://[fe80::1]",
      "http://[::ffff:127.0.0.1]",
      "http://11.0.0.1",
      "http://192.169.0.1",
      "http://169.254.169.254",
      "http://localhost.example.com",
    ])("refuses http to the public host of %s", (url) => {
      expect(() => inProduction(url).getApiBaseUrl()).toThrow(/not a private host/);
    });

    it("applies to NEXT_PUBLIC_API_BASE_URL when API_URL is unset", () => {
      const { getApiBaseUrl } = loadEnv({
        API_URL: undefined,
        NEXT_PUBLIC_API_BASE_URL: "http://public.example.com/api/v1",
        NODE_ENV: "production",
      });
      expect(() => getApiBaseUrl()).toThrow(/NEXT_PUBLIC_API_BASE_URL uses plain http/);
    });

    it("names API_URL when the refused value came from it", () => {
      expect(() => inProduction("http://api.example.com").getApiBaseUrl()).toThrow(
        /API_URL uses plain http to api\.example\.com/,
      );
    });

    it("does not apply outside production", () => {
      const url = "http://api.example.com/api/v1";
      const { getApiBaseUrl } = loadEnv({ API_URL: url, NODE_ENV: "development" });
      expect(getApiBaseUrl()).toBe(url);
    });
  });
});

describe("isDummyActionsEnabled", () => {
  it('is true only for the exact string "true"', () => {
    expect(loadEnv({ NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS: "true" }).isDummyActionsEnabled).toBe(true);
    expect(loadEnv({ NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS: "false" }).isDummyActionsEnabled).toBe(
      false,
    );
    expect(loadEnv({ NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS: "1" }).isDummyActionsEnabled).toBe(false);
    expect(loadEnv({ NEXT_PUBLIC_ENABLE_DUMMY_ACTIONS: undefined }).isDummyActionsEnabled).toBe(
      false,
    );
  });
});
