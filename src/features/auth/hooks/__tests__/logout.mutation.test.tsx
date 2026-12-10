import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";

import { logoutUser } from "@/api/auth.api";

import { useLogoutUserMutation } from "../logout.mutation";

jest.mock("@/api/auth.api", () => ({ logoutUser: jest.fn() }));

const mockLogoutUser = jest.mocked(logoutUser);

// S-19 of the 2026-11-28 audit (#264): after sign-out the next person at a shared browser must
// find none of this user's data in memory. Only the profile used to be removed; every other
// query stayed until the next full page load.

/** One query from each kind of feature: the account, a tenant's list, a tenant's detail. */
const seeded = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(["auth", "profile"], { id: "user-1", username: "someone" });
  qc.setQueryData(["metrics", "org-1", "list", {}], { items: [{ id: "metric-1" }] });
  qc.setQueryData(["metric-categories", "org-1", "detail", "cat-1"], { id: "cat-1" });
  return qc;
};

const render = (qc: QueryClient, onSuccess?: () => void) =>
  renderHook(() => useLogoutUserMutation(onSuccess), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    ),
  });

describe("useLogoutUserMutation", () => {
  beforeEach(() => mockLogoutUser.mockReset());

  it("leaves no query in the cache when sign-out succeeds", async () => {
    mockLogoutUser.mockResolvedValue(undefined);
    const qc = seeded();
    const { result } = render(qc);

    await act(() => result.current.logoutUser());

    expect(qc.getQueryCache().getAll()).toEqual([]);
  });

  it("empties the cache before the caller navigates away", async () => {
    mockLogoutUser.mockResolvedValue(undefined);
    const qc = seeded();
    let queriesAtNavigation = -1;
    const { result } = render(qc, () => {
      queriesAtNavigation = qc.getQueryCache().getAll().length;
    });

    await act(() => result.current.logoutUser());

    expect(queriesAtNavigation).toBe(0);
  });

  it("keeps the cache when sign-out fails, since the session is still live", async () => {
    mockLogoutUser.mockRejectedValue(new Error("offline"));
    const qc = seeded();
    const { result } = render(qc);

    await act(() => result.current.logoutUser().catch(() => undefined));

    expect(qc.getQueryCache().getAll()).toHaveLength(3);
  });
});
