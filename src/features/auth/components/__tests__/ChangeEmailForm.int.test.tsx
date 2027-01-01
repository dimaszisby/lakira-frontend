import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import AccountPage from "@/app/(app)/account/page";
import ChangeEmailForm from "@/features/auth/components/ChangeEmailForm";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";
import type { components } from "@/types/api/generated/lakira-backend";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));

// #418: the backend stores the change and sends a link to the new address. Nothing changes until
// that link is opened, usually in another tab.
const CHANGE_ENDPOINT = "/api/proxy/auth/change-email";
const PROFILE_ENDPOINT = "/api/proxy/auth/profile";
const OLD = "old@example.com";
const NEW = "New.Name@example.com";
const PASSWORD = "the-current-password";
const SUBMIT = { name: "Change email address" };
const EMAIL_LABEL = "New email address";
const PASSWORD_LABEL = "Current password";
const INVALID = "aria-invalid";
const TIMESTAMP = "2026-02-20T08:00:00.000Z";
const IN_USE = "Email already in use";
const SENT = `We sent a link to ${NEW}. Open it within 24 hours to finish. Until then, your address stays ${OLD}.`;

const profile = (email: string): components["schemas"]["User"] => ({
  id: "user-1",
  username: "someone",
  email,
  isPublicProfile: true,
  emailVerifiedAt: TIMESTAMP,
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
});

/** The profile, whose address the test can change as the link in another tab would. */
const withProfile = () => {
  const account = { email: OLD };
  server.use(
    http.get(PROFILE_ENDPOINT, () =>
      HttpResponse.json({ status: "success", message: "ok", data: profile(account.email) }),
    ),
  );
  return account;
};

const accept = () => {
  const body = jest.fn();
  server.use(
    http.post(CHANGE_ENDPOINT, async ({ request }) => {
      body(await request.json());
      return HttpResponse.json(
        { status: "success", message: "Check the new address", data: null },
        { status: 202 },
      );
    }),
  );
  return body;
};

const refuse = (status: number, body: object, headers?: Record<string, string>) =>
  server.use(http.post(CHANGE_ENDPOINT, () => HttpResponse.json(body, { status, headers })));

const form = () => within(screen.getByRole("form", SUBMIT));

const fill = async (
  user: ReturnType<typeof userEvent.setup>,
  { email = NEW, password = PASSWORD } = {},
) => {
  await user.type(form().getByLabelText(EMAIL_LABEL), email);
  if (password) await user.type(form().getByLabelText(PASSWORD_LABEL), password);
  await user.click(form().getByRole("button", SUBMIT));
};

describe("ChangeEmailForm", () => {
  it("sends nothing for a malformed address or without the password", async () => {
    // No handler is declared: a request would fail the test (`onUnhandledRequest: "error"`).
    const user = userEvent.setup();
    renderWithProviders(<ChangeEmailForm currentEmail={OLD} />);
    expect(screen.getByRole("form", SUBMIT)).toHaveAttribute("method", "post");

    await fill(user, { email: "not-an-address", password: "" });

    expect(await screen.findByText("Enter your current password")).toBeInTheDocument();
    expect(screen.getByLabelText(EMAIL_LABEL)).toHaveAttribute(INVALID, "true");
    expect(screen.getByLabelText(PASSWORD_LABEL)).toHaveAttribute(INVALID, "true");
  });

  it("sends the contract's two fields, says that nothing has changed yet and empties the form", async () => {
    const user = userEvent.setup();
    withProfile();
    const body = accept();
    const { container } = renderWithProviders(<ChangeEmailForm currentEmail={OLD} />);
    expect(await axe(container)).toHaveNoViolations();

    await fill(user);

    const message = await screen.findByRole("status");
    expect(message).toHaveTextContent(SENT);
    expect(message).toHaveFocus();
    expect(body).toHaveBeenCalledWith({ email: NEW, currentPassword: PASSWORD });
    await waitFor(() => expect(screen.getByLabelText(PASSWORD_LABEL)).toHaveValue(""));
    expect(screen.getByLabelText(EMAIL_LABEL)).toHaveValue("");
    expect(await axe(container)).toHaveNoViolations();
  });

  it.each([
    [
      "a wrong password",
      400,
      { errors: [{ field: "currentPassword", message: "Current password is incorrect" }] },
      "Current password is incorrect",
      PASSWORD_LABEL,
    ],
    [
      "their own address",
      400,
      {
        errors: [{ field: "email", message: "The new email must differ from the current one" }],
      },
      "The new email must differ from the current one",
      EMAIL_LABEL,
    ],
    ["an address that is in use", 409, { message: IN_USE }, IN_USE, EMAIL_LABEL],
  ])(
    "puts the refusal of %s on its field, with the focus, and keeps what was typed",
    async (_what, status, body, message, label) => {
      const user = userEvent.setup();
      refuse(status, { status: "fail", message: "Validation failed", ...body });
      const { container } = renderWithProviders(<ChangeEmailForm currentEmail={OLD} />);

      await fill(user);

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.queryByText(/Validation failed/)).not.toBeInTheDocument();
      const wrong = screen.getByLabelText(label);
      const other = screen.getByLabelText(label === EMAIL_LABEL ? PASSWORD_LABEL : EMAIL_LABEL);
      expect(wrong).toHaveAttribute(INVALID, "true");
      expect(wrong).toHaveAccessibleDescription(message);
      expect(wrong).toHaveFocus();
      expect(other).not.toHaveAttribute(INVALID, "true");
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.getByLabelText(EMAIL_LABEL)).toHaveValue(NEW);
      expect(await axe(container)).toHaveNoViolations();
    },
  );

  it("says how long to wait after too many attempts, on no field", async () => {
    const user = userEvent.setup();
    refuse(429, { status: "fail", message: "Too many" }, { "Retry-After": "900" });
    renderWithProviders(<ChangeEmailForm currentEmail={OLD} />);

    await fill(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many attempts. Try again in 15 minutes.",
    );
    expect(screen.getByLabelText(PASSWORD_LABEL)).toHaveFocus();
    expect(screen.getByLabelText(PASSWORD_LABEL)).not.toHaveAttribute(INVALID, "true");
    expect(screen.getByLabelText(EMAIL_LABEL)).not.toHaveAttribute(INVALID, "true");
  });

  it("drops the last answer when it is sent again", async () => {
    const user = userEvent.setup();
    withProfile();
    accept();
    renderWithProviders(<ChangeEmailForm currentEmail={OLD} />);
    await fill(user);
    expect(await screen.findByText(SENT)).toBeInTheDocument();

    refuse(409, { status: "fail", message: IN_USE });
    await fill(user, { email: "taken@example.com" });

    expect(await screen.findByText(IN_USE)).toBeInTheDocument();
    expect(screen.queryByText(SENT)).not.toBeInTheDocument();
  });

  it("shows the new address on the account page once the link was opened in another tab", async () => {
    const user = userEvent.setup();
    const account = withProfile();
    accept();
    server.use(
      http.get("/api/proxy/auth/sessions", () =>
        HttpResponse.json({ status: "success", message: "ok", data: { sessions: [] } }),
      ),
    );
    renderWithProviders(<AccountPage />);
    await screen.findByRole("form", SUBMIT);

    await fill(user);
    expect(await screen.findByText(SENT)).toBeInTheDocument();

    account.email = NEW.toLowerCase();
    // Coming back to the tab, once the profile counts as old.
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    act(() => void window.dispatchEvent(new Event("visibilitychange")));

    expect(
      await screen.findByText(
        `Your email address is now ${account.email}. Sign in with it from now on.`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(account.email, { selector: "dd" })).toBeInTheDocument();
    expect(screen.queryByText(SENT)).not.toBeInTheDocument();
  });
});
