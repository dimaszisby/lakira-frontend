/**
 * @jest-environment node
 *
 * An async Server Component: this reads what it hands the panel, and nothing renders. What the
 * panel makes of it is in `ConfirmEmailChangePanel.int.test.tsx`.
 */

import { cookies } from "next/headers";

import { SESSION_COOKIE_NAME } from "@/constants/app";

import ConfirmEmailChangePage from "../page";

jest.mock("next/headers", () => ({ cookies: jest.fn() }));
jest.mock("@/features/auth/components/ConfirmEmailChangePanel", () => ({
  __esModule: true,
  default: () => null,
}));

const mockCookies = cookies as jest.MockedFunction<typeof cookies>;

const open = async (searchParams: { token?: string }, cookie?: string) => {
  mockCookies.mockResolvedValue({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && cookie !== undefined ? { name, value: cookie } : undefined,
  } as unknown as Awaited<ReturnType<typeof cookies>>);
  const page = await ConfirmEmailChangePage({ searchParams: Promise.resolve(searchParams) });
  return page.props as { token: string; hasSession: boolean };
};

describe("/confirm-email-change", () => {
  // Whatever the cookie holds: its token lasts 15 minutes, and the session outlives it (ADR-0074).
  it.each([
    ["a session when there is a cookie", "any-token", true],
    ["no session without a cookie", undefined, false],
    ["no session when the cookie is empty", "", false],
  ])("hands the panel the token, and %s", async (_case, cookie, hasSession) => {
    expect(await open({ token: "t" }, cookie)).toEqual({ token: "t", hasSession });
  });

  it("passes an empty token on when the link carries none", async () => {
    expect(await open({})).toEqual({ token: "", hasSession: false });
  });
});
