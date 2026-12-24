/**
 * @jest-environment node
 *
 * An async Server Component: this reads what it hands the panel, and nothing renders. What the
 * panel makes of it is in `VerifyEmailPanel.int.test.tsx`.
 */

import { cookies } from "next/headers";

import { SESSION_COOKIE_NAME } from "@/constants/app";

import VerifyEmailPage from "../page";

jest.mock("next/headers", () => ({ cookies: jest.fn() }));
jest.mock("@/features/auth/components/VerifyEmailPanel", () => ({
  __esModule: true,
  default: () => null,
}));

const mockCookies = cookies as jest.MockedFunction<typeof cookies>;

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const makeToken = (expOffsetSeconds: number) =>
  `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    id: "u1",
    exp: Math.floor(Date.now() / 1000) + expOffsetSeconds,
  })}.sig`;

const withCookie = (value?: string) => {
  mockCookies.mockResolvedValue({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && value !== undefined ? { name, value } : undefined,
  } as unknown as Awaited<ReturnType<typeof cookies>>);
};

const open = async (searchParams: { token?: string } = { token: "t" }) =>
  (await VerifyEmailPage({ searchParams: Promise.resolve(searchParams) })).props as {
    token: string;
    hasSession: boolean;
  };

describe("/verify-email", () => {
  it("says there is a session when the cookie holds a usable token", async () => {
    withCookie(makeToken(900));
    expect(await open()).toEqual({ token: "t", hasSession: true });
  });

  // The access token lasts 15 minutes and the session 30 days, so a user who opens the email an
  // hour after signing up is still signed in (ADR-0074).
  it("says there is a session when the token in the cookie has expired", async () => {
    withCookie(makeToken(-3600));
    expect(await open()).toMatchObject({ hasSession: true });
  });

  it.each([
    ["there is no cookie", undefined],
    ["the cookie is empty", ""],
  ])("says there is no session when %s", async (_case, value) => {
    withCookie(value);
    expect(await open()).toMatchObject({ hasSession: false });
  });

  it("passes an empty token on when the link carries none", async () => {
    withCookie();
    expect(await open({})).toEqual({ token: "", hasSession: false });
  });
});
