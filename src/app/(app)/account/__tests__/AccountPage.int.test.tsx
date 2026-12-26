import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import AccountPage from "@/app/(app)/account/page";
import { hardNavigate } from "@/lib/hard-navigate";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";
import type { components } from "@/types/api/generated/lakira-backend";

const mockPush = jest.fn();

jest.mock("@/lib/hard-navigate", () => ({ hardNavigate: jest.fn() }));
const mockHardNavigate = jest.mocked(hardNavigate);

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

const PROFILE_ENDPOINT = "/api/proxy/auth/profile";
const LOGOUT_ENDPOINT = "/api/auth/logout";
const SESSIONS_ENDPOINT = "/api/proxy/auth/sessions";
const TEST_EMAIL = "testuser001@email.com";

const TIMESTAMP = "2026-02-20T08:00:00.000Z";

const ownSession: components["schemas"]["Session"] = {
  id: "session-1",
  startedAt: TIMESTAMP,
  lastUsedAt: TIMESTAMP,
  userAgent: null,
  isCurrent: true,
};

// Typed to the contract: this once carried a `role` the backend never sends, so the page's test
// passed while its Role row was blank for everyone (#332).
const profile: components["schemas"]["User"] = {
  id: "user-1",
  username: "testuser001",
  email: TEST_EMAIL,
  isPublicProfile: true,
  emailVerifiedAt: TIMESTAMP,
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
};

const mockProfile = (status: number, body?: unknown) =>
  http.get(PROFILE_ENDPOINT, () =>
    status === 200
      ? HttpResponse.json({ status: "success", message: "ok", data: body })
      : body === undefined
        ? new HttpResponse(null, { status })
        : HttpResponse.json(body, { status }),
  );

/** Records each sign-out request; the endpoint is what `AppShell.int.test.tsx` explains. */
const mockLogout = () => {
  const logoutCall = jest.fn();
  server.use(
    http.post(LOGOUT_ENDPOINT, () => {
      logoutCall();
      return HttpResponse.json({ ok: true });
    }),
  );
  return logoutCall;
};

const confirmSignOut = async () => {
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Sign out" }));
  // The confirm button shares the trigger's name (kit `mobile-sign-out`, D-02).
  const dialog = await screen.findByRole("dialog", { name: "Sign out" });
  await user.click(within(dialog).getByRole("button", { name: "Sign out" }));
};

/**
 * This page was wrapped in `withAuth` until 2026-09-22. The HOC gated the route
 * a third time — `src/proxy.ts` and `(app)/layout.tsx` already do — and fetched
 * the profile a second time to fill `userAtom`, which `useAuthProfileQuery`
 * here fills anyway. These tests pin what the page does now that it is alone.
 */
describe("AccountPage integration", () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockHardNavigate.mockReset();
    server.use(
      http.get(SESSIONS_ENDPOINT, () =>
        HttpResponse.json({ status: "success", message: "ok", data: { sessions: [ownSession] } }),
      ),
    );
  });

  it("renders the profile the query returns", async () => {
    server.use(mockProfile(200, profile));

    renderWithProviders(<AccountPage />);

    expect(await screen.findByText(TEST_EMAIL)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /account/i, level: 1 })).toBeInTheDocument();
  });

  // A role belongs to an organization, so the Organization page shows it (#332).
  it("lists the profile's fields, each with a value", async () => {
    server.use(mockProfile(200, profile));

    renderWithProviders(<AccountPage />);

    await screen.findByText(TEST_EMAIL);
    const texts = (role: string) => screen.getAllByRole(role).map((node) => node.textContent);
    expect(texts("term")).toEqual(["Username", "Email", "Profile Visibility"]);
    expect(texts("definition")).toEqual(["testuser001", TEST_EMAIL, "Public"]);
  });

  it("keeps the focus on Refresh profile while it refreshes", async () => {
    const user = userEvent.setup();
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(mockProfile(200, profile));
    renderWithProviders(<AccountPage />);
    const button = await screen.findByRole("button", { name: "Refresh profile" });
    server.use(
      http.get(PROFILE_ENDPOINT, async () => {
        await held;
        return HttpResponse.json({
          status: "success",
          message: "ok",
          data: { ...profile, username: "renamed001" },
        });
      }),
    );

    await user.click(button);
    expect(button).toHaveTextContent("Refreshing…");
    // A browser drops the focus of a button that becomes `disabled`; jsdom does not (ADR-0078).
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("aria-disabled", "true");

    answer();
    expect(await screen.findByText("renamed001")).toBeInTheDocument();
    expect(button).toHaveTextContent("Refresh profile");
    expect(button).toHaveFocus();
  });

  // The notice itself is tested in EmailVerificationNotice.int.test.tsx. The dashboard's copy can
  // be closed, so this page always shows it (#331).
  it("asks an unverified user to confirm their address, with no way to close it", async () => {
    server.use(mockProfile(200, { ...profile, emailVerifiedAt: null }));

    renderWithProviders(<AccountPage />);

    expect(
      await screen.findByText(/we sent a link to testuser001@email\.com/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dismiss notice" })).not.toBeInTheDocument();
  });

  // S-16 (#262): the form itself is tested in ChangePasswordForm.int.test.tsx.
  it("offers a change-password form alongside the profile", async () => {
    server.use(mockProfile(200, profile));

    const { container } = renderWithProviders(<AccountPage />);

    expect(await screen.findByRole("heading", { name: "Password" })).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Change password" })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("offers the theme switcher alongside the profile", async () => {
    server.use(mockProfile(200, profile));

    renderWithProviders(<AccountPage />);

    expect(await screen.findByRole("radiogroup", { name: /theme/i })).toBeInTheDocument();
  });

  /**
   * `withAuth` pushed to `/login` when the profile did not arrive; the page
   * shows its own recovery card instead. A dead session is caught by the proxy,
   * which clears both cookies on a 401 refresh cannot rescue.
   *
   * Until 2026-10-16 `fetchUserProfile` swallowed the error and returned
   * `null`, so the card could not say why. It now rethrows, and the card names
   * the failure (kit `profile-load-errors`, D-01).
   */
  it("says the session expired when the profile request is refused with 401", async () => {
    // 401 rather than 500: axios-retry would retry a 5xx three times with
    // backoff before the query ever settled.
    server.use(mockProfile(401));

    renderWithProviders(<AccountPage />);

    expect(await screen.findByText(/your session expired/i)).toBeInTheDocument();
    expect(screen.getByText(/unable to load your profile/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  it("shows the server's message when the profile request is refused with 403", async () => {
    server.use(mockProfile(403, { status: "error", message: "This account has been suspended." }));

    renderWithProviders(<AccountPage />);

    expect(await screen.findByText("This account has been suspended.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  // Below `lg` this page is the only place to sign out; the bottom bar's Account tab leads here
  // (kit `mobile-sign-out`, D-01; register F-48). The list beside it is tested in
  // SessionsCard.int.test.tsx (#334).
  it("signs out from the sessions card through the session route", async () => {
    server.use(mockProfile(200, profile));
    const logoutCall = mockLogout();

    renderWithProviders(<AccountPage />);
    expect(
      await screen.findByRole("heading", { name: "Where you're signed in" }),
    ).toBeInTheDocument();
    await confirmSignOut();

    await waitFor(() => expect(logoutCall).toHaveBeenCalledTimes(1));
    // A full document load, not `router.push`: nothing cached survives it (S-19, ADR-0020).
    await waitFor(() => expect(mockHardNavigate).toHaveBeenCalledWith("/login?signedOut=1"));
    expect(mockPush).not.toHaveBeenCalled();
  });

  // A profile that will not load can mean a session that will not either, and on a phone there
  // is no sidebar to fall back on.
  it("still offers sign-out when the profile cannot be loaded", async () => {
    server.use(mockProfile(401));
    const logoutCall = mockLogout();

    renderWithProviders(<AccountPage />);
    expect(await screen.findByText(/unable to load your profile/i)).toBeInTheDocument();
    await confirmSignOut();

    await waitFor(() => expect(logoutCall).toHaveBeenCalledTimes(1));
    // A full document load, not `router.push`: nothing cached survives it (S-19, ADR-0020).
    await waitFor(() => expect(mockHardNavigate).toHaveBeenCalledWith("/login?signedOut=1"));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("has no critical accessibility violations", async () => {
    server.use(mockProfile(200, profile));

    const { container } = renderWithProviders(<AccountPage />);
    await screen.findByText(TEST_EMAIL);

    await waitFor(async () => {
      expect(await axe(container)).toHaveNoViolations();
    });
  });
});
