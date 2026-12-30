import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import ChangePasswordForm, {
  PASSWORD_CHANGED_MESSAGE,
} from "@/features/auth/components/ChangePasswordForm";
import { authKeys } from "@/features/auth/keys";
import { server } from "@/src/test-utils/msw/server";
import { createTestQueryClient, renderWithProviders } from "@/src/test-utils/renderWithProviders";

// S-16 of the 2026-11-28 audit (#262): a signed-in user can replace a password they think is
// known, without the forgot-password email. The proxy re-issues the refresh cookie the 200
// carries, as it does for every response, so this session goes on.

const CHANGE_ENDPOINT = "/api/proxy/auth/change-password";
const CURRENT = "the-current-password";
const NEXT = "a-new-password-1";
const SUBMIT = { name: "Change password" };
const CURRENT_LABEL = "Current password";
const NEW_LABEL = "New password";
const INVALID = "aria-invalid";

const fill = async (
  user: ReturnType<typeof userEvent.setup>,
  { current = CURRENT, password = NEXT, confirmation = NEXT } = {},
) => {
  if (current) await user.type(screen.getByLabelText(CURRENT_LABEL), current);
  await user.type(screen.getByLabelText(NEW_LABEL), password);
  await user.type(screen.getByLabelText("Confirm new password"), confirmation);
  await user.click(screen.getByRole("button", SUBMIT));
};

const refuse = (status: number, body: object, headers?: Record<string, string>) =>
  server.use(http.post(CHANGE_ENDPOINT, () => HttpResponse.json(body, { status, headers })));

describe("ChangePasswordForm integration", () => {
  it("declares the post method in its markup", () => {
    renderWithProviders(<ChangePasswordForm />);
    // Every form declares POST, whatever the state of the page's scripts (ADR-0058).
    expect(screen.getByRole("form", SUBMIT)).toHaveAttribute("method", "post");
  });

  it("requires the current password without sending anything", async () => {
    // No handler is declared: a request would fail the test (`onUnhandledRequest: "error"`).
    const user = userEvent.setup();
    renderWithProviders(<ChangePasswordForm />);

    await fill(user, { current: "" });

    expect(await screen.findByText("Enter your current password")).toBeInTheDocument();
    expect(screen.getByLabelText(CURRENT_LABEL)).toHaveAttribute(INVALID, "true");
  });

  it("refuses a short or mismatched new password without sending anything", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ChangePasswordForm />);

    await fill(user, { password: "7-chars", confirmation: "different-1" });

    expect(await screen.findByText("Password must be at least 8 characters")).toBeInTheDocument();
    expect(screen.getByText("Passwords do not match")).toBeInTheDocument();
  });

  it("sends the contract's three fields, says what changed and empties the form", async () => {
    const user = userEvent.setup();
    const body = jest.fn();
    server.use(
      http.post(CHANGE_ENDPOINT, async ({ request }) => {
        body(await request.json());
        return HttpResponse.json({ status: "success", message: "OK", data: { message: "OK" } });
      }),
    );

    const { container } = renderWithProviders(<ChangePasswordForm />);
    expect(await axe(container)).toHaveNoViolations();

    await fill(user);

    const message = await screen.findByRole("status");
    expect(message).toHaveTextContent(PASSWORD_CHANGED_MESSAGE);
    // Written out: the constant alone would pass whatever it says (#397).
    expect(message).toHaveTextContent(
      "Invites you sent that nobody has accepted yet have stopped working.",
    );
    // The fields were disabled while the request ran, which left the focus on the page's body (#380).
    expect(message).toHaveFocus();
    expect(body).toHaveBeenCalledWith({
      currentPassword: CURRENT,
      password: NEXT,
      passwordConfirmation: NEXT,
    });
    await waitFor(() => expect(screen.getByLabelText(CURRENT_LABEL)).toHaveValue(""));
    expect(screen.getByLabelText(NEW_LABEL)).toHaveValue("");
    expect(screen.getByLabelText("Confirm new password")).toHaveValue("");
    expect(await axe(container)).toHaveNoViolations();
  });

  // The backend ends every other session, and the card below lists them (#334).
  it("asks for the list of sessions again once the password has changed", async () => {
    const user = userEvent.setup();
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(authKeys.sessions(), []);
    server.use(
      http.post(CHANGE_ENDPOINT, () =>
        HttpResponse.json({ status: "success", message: "OK", data: { message: "OK" } }),
      ),
    );

    renderWithProviders(<ChangePasswordForm />, { queryClient });
    await fill(user);

    expect(await screen.findByRole("status")).toBeInTheDocument();
    expect(queryClient.getQueryState(authKeys.sessions())?.isInvalidated).toBe(true);
  });

  // Until #355 a refusal was one line above the form, "Validation failed, ...", with no field marked,
  // and the focus was lost, because the fields are disabled while the request runs.
  it.each([
    ["the current password", "currentPassword", "Current password is incorrect", CURRENT_LABEL],
    [
      "the new password",
      "password",
      "The new password must differ from the current one",
      NEW_LABEL,
    ],
  ])(
    "puts an error about %s on its field, with the focus, and keeps what was typed",
    async (_what, field, message, label) => {
      const user = userEvent.setup();
      refuse(400, { status: "fail", message: "Validation failed", errors: [{ field, message }] });

      const { container } = renderWithProviders(<ChangePasswordForm />);
      await fill(user);

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.queryByText(/Validation failed/)).not.toBeInTheDocument();

      const wrong = screen.getByLabelText(label);
      const other = screen.getByLabelText(label === NEW_LABEL ? CURRENT_LABEL : NEW_LABEL);
      expect(wrong).toHaveAttribute(INVALID, "true");
      expect(wrong).toHaveAccessibleDescription(message);
      expect(wrong).toHaveFocus();
      expect(other).not.toHaveAttribute(INVALID, "true");

      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.getByLabelText(CURRENT_LABEL)).toHaveValue(CURRENT);
      expect(screen.getByLabelText(NEW_LABEL)).toHaveValue(NEXT);
      expect(await axe(container)).toHaveNoViolations();
    },
  );

  it("says how long to wait after too many wrong attempts, on no field, with the focus in the form", async () => {
    const user = userEvent.setup();
    refuse(
      429,
      { status: "fail", message: "Too many incorrect passwords. Please try again later." },
      { "Retry-After": "900" },
    );

    renderWithProviders(<ChangePasswordForm />);
    await fill(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many attempts. Try again in 15 minutes.",
    );
    const current = screen.getByLabelText(CURRENT_LABEL);
    expect(current).toHaveFocus();
    expect(current).not.toHaveAttribute(INVALID, "true");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("forgets the last refusal when the password is sent again", async () => {
    const user = userEvent.setup();
    const message = "Current password is incorrect";
    refuse(400, { errors: [{ field: "currentPassword", message }] });

    renderWithProviders(<ChangePasswordForm />);
    await fill(user);
    expect(await screen.findByText(message)).toBeInTheDocument();

    server.use(
      http.post(CHANGE_ENDPOINT, () =>
        HttpResponse.json({ status: "success", message: "OK", data: { message: "OK" } }),
      ),
    );
    await user.click(screen.getByRole("button", SUBMIT));

    expect(await screen.findByRole("status")).toHaveTextContent(PASSWORD_CHANGED_MESSAGE);
    expect(screen.queryByText(message)).not.toBeInTheDocument();
    expect(screen.getByLabelText(CURRENT_LABEL)).not.toHaveAttribute(INVALID, "true");
  });

  it("says that it is updating while the request is in flight", async () => {
    const user = userEvent.setup();
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(CHANGE_ENDPOINT, async () => {
        await held;
        return HttpResponse.json({ status: "success", message: "OK", data: { message: "OK" } });
      }),
    );

    renderWithProviders(<ChangePasswordForm />);
    await fill(user);

    expect(await screen.findByRole("button", { name: "Updating…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    release();
    expect(await screen.findByRole("status")).toBeInTheDocument();
  });
});
