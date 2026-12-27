import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";
import type { ComponentPropsWithoutRef, MouseEvent } from "react";
import { toast } from "react-hot-toast";

import { hardNavigate, hardReload } from "@/lib/hard-navigate";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";
import { Toaster } from "@/ui/Toaster";

import AppShell from "../AppShell";

const mockPush = jest.fn();

jest.mock("@/lib/hard-navigate", () => ({ hardNavigate: jest.fn(), hardReload: jest.fn() }));
const mockHardNavigate = jest.mocked(hardNavigate);
const mockHardReload = jest.mocked(hardReload);

jest.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({
    push: mockPush,
  }),
}));

jest.mock("next/link", () => {
  type LinkShimProps = Omit<ComponentPropsWithoutRef<"a">, "href"> & { href: string };

  const LinkShim = ({ href, onClick, children, ...rest }: LinkShimProps) => (
    <a
      href={href}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        onClick?.(event);
      }}
      {...rest}
    >
      {children}
    </a>
  );

  return LinkShim;
});

const LOGOUT_ENDPOINT = "/api/auth/logout";

const renderShell = () =>
  renderWithProviders(
    <AppShell>
      <div>Page content</div>
    </AppShell>,
  );

const confirmSignOut = async () => {
  const user = userEvent.setup();

  await user.click(screen.getByRole("button", { name: "Sign out" }));
  // The confirm button shares the trigger's name (kit `mobile-sign-out`, D-02).
  const dialog = await screen.findByRole("dialog", { name: "Sign out" });
  await user.click(within(dialog).getByRole("button", { name: "Sign out" }));
};

describe("AppShell integration", () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockHardNavigate.mockReset();
    mockHardReload.mockReset();
  });

  // The library keeps its messages from one test to the next, and an error stays until it is closed.
  afterEach(() => act(() => toast.remove()));

  it("renders the page inside the shell's main landmark", () => {
    renderShell();

    expect(screen.getByRole("main")).toHaveTextContent("Page content");
  });

  /**
   * Sign-out used to post to `/api/proxy/auth/logout`. That revoked the token
   * family upstream and changed nothing on this origin — the proxy strips
   * `Set-Cookie`, and the route that deletes the cookies was never reached. The
   * app then reported success and pushed to `/login`, which redirected back to
   * the dashboard on the cookie that was still there. The endpoint is the whole
   * fix, so it is what this asserts.
   *
   * This case lived in `Sidebar.int.test.tsx` until the sidebar stopped owning
   * the mutation (kit `unquarantine-layout-files`, D-02).
   */
  it("signs out through the session route, not the backend proxy", async () => {
    const logoutCall = jest.fn();

    server.use(
      http.post(LOGOUT_ENDPOINT, () => {
        logoutCall();
        return HttpResponse.json({ ok: true });
      }),
    );

    renderShell();
    await confirmSignOut();

    await waitFor(() => expect(logoutCall).toHaveBeenCalledTimes(1));
    // A full document load, not `router.push`: nothing cached survives it (S-19, ADR-0020).
    await waitFor(() => expect(mockHardNavigate).toHaveBeenCalledWith("/login?signedOut=1"));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("keeps the user where they are when sign-out fails", async () => {
    server.use(http.post(LOGOUT_ENDPOINT, () => new HttpResponse(null, { status: 500 })));

    renderShell();
    await confirmSignOut();

    await waitFor(() =>
      expect(
        within(screen.getByRole("dialog", { name: "Sign out" })).getByRole("button", {
          name: "Sign out",
        }),
      ).toBeEnabled(),
    );
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockHardNavigate).not.toHaveBeenCalled();
  });

  // The question is still open then, and everything outside a dialog is switched off (#407, ADR-0087).
  it("says that sign-out failed where a screen reader is told, and once", async () => {
    let refusals = 0;
    server.use(
      http.post(LOGOUT_ENDPOINT, () => {
        refusals += 1;
        return new HttpResponse(null, { status: 500 });
      }),
    );
    const { container: messages } = render(<Toaster />);
    const { container: shell } = renderShell();
    await confirmSignOut();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Logout failed. Please try again.");
    expect(shell.closest("[inert]")).not.toBeNull();
    expect(alert.closest("[inert]")).toBeNull();
    expect(await axe(messages)).toHaveNoViolations();

    // A second try takes the first message away.
    const dialog = screen.getByRole("dialog", { name: "Sign out" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(refusals).toBe(2));
    await waitFor(() => expect(alert).not.toBeInTheDocument());
    expect(await screen.findAllByRole("alert")).toHaveLength(1);
  });

  // Every signed-in page renders inside the shell, so this is the wiring that
  // keeps one out of the back-forward cache after sign-out (#286, ADR-0065).
  it("reloads a signed-in page restored from the back-forward cache", () => {
    renderShell();

    const restored = new Event("pageshow");
    Object.defineProperty(restored, "persisted", { value: true });
    window.dispatchEvent(restored);

    expect(mockHardReload).toHaveBeenCalledTimes(1);
  });

  it("has no critical accessibility violations", async () => {
    const { container } = renderShell();

    expect(await axe(container)).toHaveNoViolations();
  });
});
