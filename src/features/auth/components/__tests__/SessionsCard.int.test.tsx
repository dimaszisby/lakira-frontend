import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import SessionsCard from "@/features/auth/components/SessionsCard";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";
import type { components } from "@/types/api/generated/lakira-backend";
import { formatHuman } from "@/utils/date-io";

// #334: a user sees where they are signed in, and ends the others with their password.

type Session = components["schemas"]["Session"];

const SESSIONS_ENDPOINT = "/api/proxy/auth/sessions";
const END_OTHERS_ENDPOINT = `${SESSIONS_ENDPOINT}/end-others`;
const PASSWORD = "the-current-password";
const INCORRECT = "Current password is incorrect";
const PASSWORD_LABEL = "Current password";
const END_ALL = "End all other sessions";
const SIGN_OUT = "Sign out";
const NOT_ALLOWED = "Not allowed";
const TRY_AGAIN = "Try again";
const NOWHERE_ELSE = "You're not signed in anywhere else.";
const IPHONE_NAME = "Safari on iPhone";
const FIFTEEN_MINUTES = /can keep working for up to 15 minutes/;

const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";

const session = (id: string, values: Partial<Session> = {}): Session => ({
  id,
  startedAt: "2026-12-20T08:15:00.000Z",
  lastUsedAt: "2026-12-24T09:30:00.000Z",
  userAgent: CHROME,
  isCurrent: false,
  ...values,
});

const OWN = session("own", { isCurrent: true });
const PHONE = session("phone", { userAgent: IPHONE });
const LAPTOP = session("laptop", { startedAt: "2026-12-01T07:00:00.000Z" });

const listed = (sessions: Session[]) =>
  HttpResponse.json({ status: "success", message: "OK", data: { sessions } });
const done = () => HttpResponse.json({ status: "success", message: "OK", data: { message: "OK" } });

/** A backend that lists what is still open, and records what it was asked to end. */
const backend = (initial: Session[]) => {
  let open = initial;
  const ended = jest.fn();
  server.use(
    http.get(SESSIONS_ENDPOINT, () => listed(open)),
    http.post(END_OTHERS_ENDPOINT, async ({ request }) => {
      ended("others", await request.json());
      open = open.filter((entry) => entry.isCurrent);
      return done();
    }),
    http.post(`${SESSIONS_ENDPOINT}/:id/end`, async ({ request, params }) => {
      ended(params.id, await request.json());
      open = open.filter((entry) => entry.id !== params.id);
      return done();
    }),
  );
  return ended;
};

const refuse = (status: number, body: object, headers?: Record<string, string>) =>
  server.use(
    http.post(`${SESSIONS_ENDPOINT}/:id/end`, () => HttpResponse.json(body, { status, headers })),
  );

const renderCard = () =>
  renderWithProviders(<SessionsCard signOut={<button type="button">{SIGN_OUT}</button>} />);

const rows = () => screen.getAllByRole("listitem");
const phoneButton = () => screen.findByRole("button", { name: /^End session: Safari on iPhone/ });

const openPhoneDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await phoneButton());
  return screen.findByRole("dialog", { name: "End this session?" });
};

const submit = async (user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) => {
  await user.type(within(dialog).getByLabelText(PASSWORD_LABEL), PASSWORD);
  await user.click(within(dialog).getByRole("button", { name: "End session" }));
};

describe("SessionsCard integration", () => {
  it("lists this device first, then the others, with when each started and was last used", async () => {
    backend([OWN, PHONE]);
    const { container } = renderCard();

    await phoneButton();
    const [own, phone] = rows();
    const started = formatHuman(OWN.startedAt, { withTime: true });
    const used = formatHuman(OWN.lastUsedAt, { withTime: true });

    expect(own).toHaveTextContent("Chrome on Mac");
    expect(own).toHaveTextContent("This device");
    expect(within(own).getByRole("button")).toHaveAccessibleName(SIGN_OUT);

    expect(phone).toHaveTextContent(IPHONE_NAME);
    expect(phone).not.toHaveTextContent("This device");
    for (const row of [own, phone]) {
      expect(row).toHaveTextContent(`Signed in ${started}`);
      expect(row).toHaveTextContent(`Last used ${used}`);
    }
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows an unknown browser's text as text, never as markup or as its name", async () => {
    const text = '<img src="x" alt="Your own device">';
    backend([OWN, session("odd", { userAgent: text })]);
    renderCard();

    expect(await screen.findByText("Unknown browser")).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Your own device" })).not.toBeInTheDocument();
  });

  it("names every End button, with two of the same browser", async () => {
    backend([OWN, session("one"), LAPTOP]);
    renderCard();

    const names = (
      await screen.findAllByRole("button", { name: /^End session: Chrome on Mac/ })
    ).map((button) => button.getAttribute("aria-label"));
    expect(new Set(names).size).toBe(2);
  });

  it("says so when there is no other session, with nothing to end", async () => {
    backend([OWN]);
    renderCard();

    expect(await screen.findByText(NOWHERE_ELSE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^End/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: SIGN_OUT })).toBeInTheDocument();
  });

  it("ends one session after the password, says what that means, and moves the focus there", async () => {
    const user = userEvent.setup();
    const ended = backend([OWN, PHONE, LAPTOP]);
    renderCard();

    const dialog = await openPhoneDialog(user);
    expect(dialog).toHaveAccessibleDescription(expect.stringMatching(FIFTEEN_MINUTES));
    expect(dialog).toHaveAccessibleDescription(expect.stringContaining(IPHONE_NAME));
    expect(within(dialog).getByLabelText(PASSWORD_LABEL)).toHaveFocus();
    expect(within(dialog).getByRole("form")).toHaveAttribute("method", "post");
    expect(await axe(document.body)).toHaveNoViolations();
    await submit(user, dialog);

    const message = await screen.findByText(/^Safari on iPhone was signed out\./);
    expect(message).toHaveTextContent(FIFTEEN_MINUTES);
    expect(message).toHaveFocus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(ended.mock.calls).toEqual([["phone", { currentPassword: PASSWORD }]]);
    expect(rows()).toHaveLength(2);
    expect(screen.queryByText(IPHONE_NAME)).not.toBeInTheDocument();
  });

  it("ends every other session at once", async () => {
    const user = userEvent.setup();
    const ended = backend([OWN, PHONE, LAPTOP]);
    renderCard();

    await user.click(await screen.findByRole("button", { name: END_ALL }));
    const dialog = await screen.findByRole("dialog", { name: "End all other sessions?" });
    expect(dialog).toHaveAccessibleDescription(expect.stringMatching(FIFTEEN_MINUTES));
    await user.type(within(dialog).getByLabelText(PASSWORD_LABEL), PASSWORD);
    await user.click(within(dialog).getByRole("button", { name: END_ALL }));

    expect(await screen.findByText(/^You were signed out everywhere else\./)).toHaveFocus();
    expect(ended.mock.calls).toEqual([["others", { currentPassword: PASSWORD }]]);
    expect(screen.getByText(NOWHERE_ELSE)).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
  });

  it("asks for the password before sending anything", async () => {
    const user = userEvent.setup();
    const ended = backend([OWN, PHONE]);
    renderCard();

    const dialog = await openPhoneDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "End session" }));

    expect(await within(dialog).findByText("Enter your current password")).toBeInTheDocument();
    expect(ended).not.toHaveBeenCalled();
  });

  it("puts a wrong password on its field, and keeps the dialog and the session", async () => {
    const user = userEvent.setup();
    backend([OWN, PHONE]);
    refuse(400, {
      status: "fail",
      message: "Validation failed",
      errors: [{ field: "currentPassword", message: INCORRECT }],
    });
    renderCard();

    const dialog = await openPhoneDialog(user);
    await submit(user, dialog);

    const field = within(dialog).getByLabelText(PASSWORD_LABEL);
    await waitFor(() => expect(field).toHaveAccessibleDescription(INCORRECT));
    expect(field).toBeInvalid();
    expect(field).toHaveFocus();
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    expect(await axe(document.body)).toHaveNoViolations();
  });

  it("says how long to wait after too many wrong passwords", async () => {
    const user = userEvent.setup();
    backend([OWN, PHONE]);
    refuse(
      429,
      { status: "fail", message: "Too many incorrect passwords." },
      { "Retry-After": "900" },
    );
    renderCard();

    const dialog = await openPhoneDialog(user);
    await submit(user, dialog);

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Too many attempts. Try again in 15 minutes.",
    );
    expect(within(dialog).getByLabelText(PASSWORD_LABEL)).toHaveFocus();
  });

  it("says when the session had already ended, and takes it off the list", async () => {
    const user = userEvent.setup();
    let open = [OWN, PHONE];
    server.use(
      http.get(SESSIONS_ENDPOINT, () => listed(open)),
      http.post(`${SESSIONS_ENDPOINT}/:id/end`, () => {
        open = [OWN];
        return HttpResponse.json({ status: "fail", message: "Session not found" }, { status: 404 });
      }),
    );
    renderCard();

    await submit(user, await openPhoneDialog(user));

    expect(await screen.findByText("Safari on iPhone was already signed out.")).toHaveFocus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText(NOWHERE_ELSE)).toBeInTheDocument();
  });

  it("returns the focus to the End button when the dialog is cancelled", async () => {
    const user = userEvent.setup();
    const ended = backend([OWN, PHONE]);
    renderCard();

    const dialog = await openPhoneDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await phoneButton()).toHaveFocus();
    expect(ended).not.toHaveBeenCalled();
  });

  // On a phone this card is the only place to sign out, so it works whatever the list does.
  it("stays open while the session is being ended, so its result is always shown", async () => {
    const user = userEvent.setup();
    backend([OWN, PHONE]);
    let answer = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post(`${SESSIONS_ENDPOINT}/phone/end`, async () => {
        await answered;
        return done();
      }),
    );
    renderCard();

    const dialog = await openPhoneDialog(user);
    await submit(user, dialog);
    expect(await within(dialog).findByRole("button", { name: "Ending…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    answer();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText(/^Safari on iPhone was signed out\./)).toHaveFocus();
  });

  it("forgets a wrong password's error once the dialog is closed", async () => {
    const user = userEvent.setup();
    backend([OWN, PHONE]);
    refuse(400, { errors: [{ field: "currentPassword", message: INCORRECT }] });
    renderCard();

    const first = await openPhoneDialog(user);
    await submit(user, first);
    await within(first).findByText(INCORRECT);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const second = await openPhoneDialog(user);
    expect(within(second).queryByText(INCORRECT)).not.toBeInTheDocument();
    expect(within(second).getByLabelText(PASSWORD_LABEL)).toHaveValue("");
  });

  it("offers sign-out and another try when the list cannot be loaded", async () => {
    const user = userEvent.setup();
    let answer = () =>
      HttpResponse.json({ status: "fail", message: NOT_ALLOWED }, { status: 403 }) as Response;
    server.use(http.get(SESSIONS_ENDPOINT, () => answer()));
    const { container } = renderCard();

    expect(await screen.findByRole("alert")).toHaveTextContent(NOT_ALLOWED);
    expect(screen.getByRole("button", { name: SIGN_OUT })).toBeInTheDocument();
    expect(screen.queryByText(NOWHERE_ELSE)).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    answer = () => listed([OWN, PHONE]) as Response;
    await user.click(screen.getByRole("button", { name: TRY_AGAIN }));
    expect(await phoneButton()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // The button used to go away on the press, and the focus with it, also when the list failed again.
  it("keeps the focus on Try again until the list has loaded", async () => {
    const user = userEvent.setup();
    let answer = () => {};
    let answered = Promise.resolve();
    server.use(
      http.get(SESSIONS_ENDPOINT, async () => {
        await answered;
        return HttpResponse.json({ status: "fail", message: NOT_ALLOWED }, { status: 403 });
      }),
    );
    renderCard();

    const retry = await screen.findByRole("button", { name: TRY_AGAIN });
    answered = new Promise((resolve) => {
      answer = resolve;
    });
    await user.click(retry);
    expect(retry).toHaveTextContent("Refreshing…");

    answer();
    expect(await screen.findByRole("alert")).toHaveTextContent(NOT_ALLOWED);
    expect(retry).toHaveTextContent(TRY_AGAIN);
    expect(retry).toHaveFocus();
  });

  // The same element before and after: a sign-out dialog opened while the list loads stays open.
  it("keeps the sign-out control in place while the list loads", async () => {
    backend([OWN, PHONE]);
    renderCard();

    const before = screen.getByRole("button", { name: SIGN_OUT });
    await phoneButton();
    expect(screen.getByRole("button", { name: SIGN_OUT })).toBe(before);
  });
});
