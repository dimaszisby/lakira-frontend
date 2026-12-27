import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "react-hot-toast";

import { loginUser, registerUser } from "@/api/auth.api";
import { showError } from "@/lib/show-error";
import { Toaster } from "@/ui/Toaster";

import { useLoginUserMutation } from "../login.mutation";
import { useRegisterUserMutation } from "../register.mutation";

jest.mock("@/api/auth.api", () => ({ loginUser: jest.fn(), registerUser: jest.fn() }));

// A session that ends by itself leads to the sign-in page without a full load, so a message stays,
// and the next person at that browser would read it (ADR-0088).
const LOGIN = { email: "ada@example.com", password: "a-password" };
const REGISTRATION = { ...LOGIN, username: "ada", passwordConfirmation: LOGIN.password };
const TOLD = "The invitation to sam@example.com was not sent. Not now";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    {children}
    <Toaster />
  </QueryClientProvider>
);

describe.each([
  ["signing in", jest.mocked(loginUser), () => useLoginUserMutation().loginUser, LOGIN],
  [
    "registering",
    jest.mocked(registerUser),
    () => useRegisterUserMutation().registerUser,
    REGISTRATION,
  ],
])("%s", (_way, call, useWay, input) => {
  afterEach(() => act(() => toast.remove()));

  const attempt = async () => {
    const { result } = renderHook(useWay as () => (input: unknown) => Promise<unknown>, {
      wrapper,
    });
    act(() => {
      showError(TOLD);
      showError("Another one");
    });
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    await act(() => result.current(input).catch(() => undefined));
  };

  it("closes every message that was left", async () => {
    call.mockResolvedValue({ user: null } as never);
    await attempt();

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  // A guard: nothing closed them before #423 either.
  it("keeps them when it is refused", async () => {
    call.mockRejectedValue(new Error("no"));
    await attempt();
    // Longer than a closed message takes to go.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 600)));

    expect(screen.getAllByRole("alert")).toHaveLength(2);
  });
});
