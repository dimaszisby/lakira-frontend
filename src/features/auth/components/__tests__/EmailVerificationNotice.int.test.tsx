import { focusManager } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import EmailVerificationNotice from "@/features/auth/components/EmailVerificationNotice";
import { authKeys } from "@/features/auth/keys";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

// Until #331 only the Account page said that an address was waiting to be confirmed, and it did not
// say what that kept locked. The notice is also the only in-app way back for a user whose email
// went missing (register row F-41).

const PROFILE_ENDPOINT = "/api/proxy/auth/profile";
const RESEND_ENDPOINT = "/api/proxy/auth/resend-verification";
const TITLE = "Confirm your email address";
const RESEND = { name: "Send a new link" };
const DISMISS = { name: "Dismiss notice" };
const SENT = /^Sent\./;

const UNVERIFIED = {
  id: "user-1",
  username: "ada",
  email: "ada@example.com",
  isPublicProfile: true,
  emailVerifiedAt: null,
};
const VERIFIED = { ...UNVERIFIED, emailVerifiedAt: "2026-12-25T08:00:00.000Z" };

const ok = (data: unknown) => HttpResponse.json({ status: "success", message: "OK", data });
const answerProfile = (profile: unknown) =>
  server.use(http.get(PROFILE_ENDPOINT, () => ok(profile)));

/** In a `main`, as on every signed-in page: it is where focus goes when the notice leaves. */
const renderNotice = (
  props: { dismissible?: boolean } = {},
  options: Parameters<typeof renderWithProviders>[1] = {},
) =>
  renderWithProviders(
    <main tabIndex={-1}>
      <EmailVerificationNotice {...props} />
    </main>,
    options,
  );

describe("EmailVerificationNotice integration", () => {
  it("names the address and the one thing that is locked", async () => {
    answerProfile(UNVERIFIED);

    const { container } = renderNotice({ dismissible: true });

    expect(await screen.findByText(TITLE)).toBeInTheDocument();
    expect(screen.getByText(/we sent a link to ada@example\.com/i)).toBeInTheDocument();
    expect(screen.getByText(/you can't invite people to your organization/i)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(TITLE);
    expect(await axe(container)).toHaveNoViolations();
  });

  // Signing up caches the profile it answers with, so the dashboard says it at once.
  it("shows without a request when the profile is already there", () => {
    renderNotice({}, { initialQueryData: [{ queryKey: authKeys.profile(), data: UNVERIFIED }] });

    expect(screen.getByText(TITLE)).toBeInTheDocument();
  });

  it("stays away from a user whose address is confirmed", async () => {
    const asked = jest.fn();
    server.use(
      http.get(PROFILE_ENDPOINT, () => {
        asked();
        return ok(VERIFIED);
      }),
    );

    renderNotice();

    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });

  it("says nothing when the profile cannot be loaded", async () => {
    const asked = jest.fn();
    server.use(
      http.get(PROFILE_ENDPOINT, () => {
        asked();
        return HttpResponse.json({ status: "fail", message: "Forbidden" }, { status: 403 });
      }),
    );

    renderNotice();
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();

    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  describe("closing it", () => {
    it("hides it everywhere it can be closed, and keeps it where it cannot", async () => {
      const user = userEvent.setup();
      answerProfile(UNVERIFIED);

      renderWithProviders(
        <main tabIndex={-1}>
          <EmailVerificationNotice dismissible />
          <EmailVerificationNotice />
        </main>,
      );
      expect(await screen.findAllByText(TITLE)).toHaveLength(2);
      expect(screen.getAllByRole("button", DISMISS)).toHaveLength(1);

      await user.click(screen.getByRole("button", DISMISS));

      expect(screen.getAllByText(TITLE)).toHaveLength(1);
      expect(screen.queryByRole("button", DISMISS)).not.toBeInTheDocument();
    });

    it("hands focus to the page's main area", async () => {
      const user = userEvent.setup();
      answerProfile(UNVERIFIED);
      renderNotice({ dismissible: true });

      await user.click(await screen.findByRole("button", DISMISS));

      expect(screen.getByRole("main")).toHaveFocus();
    });
  });

  // The emailed link opens in another tab. Confirming there changes nothing in this one until the
  // user comes back to it.
  it("goes away when the user returns after confirming in another tab", async () => {
    answerProfile(UNVERIFIED);
    renderNotice();
    await screen.findByText(TITLE);
    // It counts the profile as fresh for a second, so that mounting asks for it only once.
    await act(() => new Promise((resolve) => setTimeout(resolve, 1_050)));

    answerProfile(VERIFIED);
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));

    await waitFor(() => expect(screen.queryByText(TITLE)).not.toBeInTheDocument());
    act(() => focusManager.setFocused(undefined));
  });

  describe("sending a new link", () => {
    it("says it was sent, and keeps the keyboard user in place", async () => {
      const user = userEvent.setup();
      const sent = jest.fn();
      answerProfile(UNVERIFIED);
      server.use(
        http.post(RESEND_ENDPOINT, () => {
          sent();
          return ok({ message: "OK" });
        }),
      );

      const { container } = renderNotice();
      await user.click(await screen.findByRole("button", RESEND));

      expect(await screen.findByText(SENT)).toHaveFocus();
      expect(sent).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("button", RESEND)).not.toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it("shows the server's own sentence when it refuses", async () => {
      const user = userEvent.setup();
      answerProfile(UNVERIFIED);
      server.use(
        http.post(RESEND_ENDPOINT, () =>
          HttpResponse.json(
            { status: "error", message: "A verification email was sent recently. Wait a minute." },
            { status: 429 },
          ),
        ),
      );

      renderNotice();
      await user.click(await screen.findByRole("button", RESEND));

      expect(
        await screen.findByText("A verification email was sent recently. Wait a minute."),
      ).toBeInTheDocument();
      expect(screen.queryByText(/request failed with status code/i)).not.toBeInTheDocument();
      expect(screen.queryByText(SENT)).not.toBeInTheDocument();
    });

    it("sends one link, however often the button is pressed", async () => {
      const user = userEvent.setup();
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const sent = jest.fn();
      answerProfile(UNVERIFIED);
      server.use(
        http.post(RESEND_ENDPOINT, async () => {
          sent();
          await held;
          return ok({ message: "OK" });
        }),
      );

      renderNotice();
      await user.click(await screen.findByRole("button", RESEND));

      const sending = screen.getByRole("button", { name: "Sending…" });
      // Not `disabled`: it has the focus, which a browser would take away (ADR-0078).
      expect(sending).toHaveAttribute("aria-disabled", "true");
      expect(sending).toBeEnabled();
      await user.click(sending);

      release();
      expect(await screen.findByText(SENT)).toBeInTheDocument();
      expect(sent).toHaveBeenCalledTimes(1);
    });
  });
});
