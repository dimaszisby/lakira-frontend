import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { delay, http, HttpResponse } from "msw";

import ConfirmEmailChangePanel from "@/features/auth/components/ConfirmEmailChangePanel";
import { authKeys } from "@/features/auth/keys";
import { server } from "@/src/test-utils/msw/server";
import { createTestQueryClient, renderWithProviders } from "@/src/test-utils/renderWithProviders";

const CONFIRM_URL = "/api/proxy/auth/confirm-email-change";
const TOKEN = "plain-email-change-token";
const CHANGED = "Email address changed";
const UNCONFIRMED = "Your new address is not confirmed yet";
const LOGIN = { name: "Go to login" };
const ACCOUNT = { name: "Go to your account" };
const TRY_AGAIN = { name: "Try again" };

// Strict Mode, as `next dev` has: its double mount must not spend the token twice. See
// `VerifyEmailPanel.int.test.tsx`.
const renderPanel = (token: string, hasSession = false, queryClient = createTestQueryClient()) =>
  renderWithProviders(<ConfirmEmailChangePanel token={token} hasSession={hasSession} />, {
    reactStrictMode: true,
    queryClient,
  });

/** Gives each request the next of `statuses`, and returns what was sent. */
const answer = (...statuses: number[]) => {
  const sent: unknown[] = [];
  server.use(
    http.post(CONFIRM_URL, async ({ request }) => {
      sent.push(await request.json());
      const status = statuses[sent.length - 1];
      return HttpResponse.json(
        { status: status < 400 ? "success" : "fail", message: `Answer ${status}`, data: null },
        { status },
      );
    }),
  );
  return sent;
};

const title = (name: string) => screen.findByRole("heading", { level: 1, name });

describe("ConfirmEmailChangePanel", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ["signed out", false, LOGIN, "/login"],
    ["signed in", true, ACCOUNT, "/account"],
  ])("changes the address once, and leads on, %s", async (_case, hasSession, link, href) => {
    const sent = answer(200);
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(authKeys.profile(), { email: "old@example.com" });
    const { container } = renderPanel(TOKEN, hasSession, queryClient);

    expect(await title(CHANGED)).toBeInTheDocument();
    expect(screen.getByText("Sign in with your new address from now on.")).toBeInTheDocument();
    expect(screen.getByRole("link", link)).toHaveAttribute("href", href);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(sent).toEqual([{ token: TOKEN }]);
    expect(queryClient.getQueryState(authKeys.profile())?.isInvalidated).toBe(true);
    expect(await axe(container)).toHaveNoViolations();
  });

  it.each([
    [400, "This link no longer works", /replaced by a newer one, or expired/],
    [409, "This address is taken", /your address has not changed/],
  ])("says why after a %d, and offers no second try", async (status, heading, text) => {
    answer(status);
    const { container } = renderPanel(TOKEN);

    expect(await title(heading)).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("button", TRY_AGAIN)).not.toBeInTheDocument();
    expect(screen.getByRole("link", LOGIN)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("says where to get a new link, signed in or not", async () => {
    answer(400, 400);
    const { unmount } = renderPanel(TOKEN);
    expect(await screen.findByText(/Sign in to see your address/)).toBeInTheDocument();
    unmount();

    renderPanel(TOKEN, true);
    expect(await screen.findByText(/Your account page shows your address/)).toBeInTheDocument();
  });

  it.each([429, 502])(
    "can try again after a %d, which leaves the link as it was",
    async (status) => {
      const user = userEvent.setup();
      const sent = answer(status, status, 200);
      const { container } = renderPanel(TOKEN);

      expect(await title(UNCONFIRMED)).toBeInTheDocument();
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();

      const button = screen.getByRole("button", TRY_AGAIN);
      await user.click(button);
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(await title(UNCONFIRMED)).toBeInTheDocument();
      expect(button).toHaveFocus();

      await user.click(button);
      expect(await title(CHANGED)).toBeInTheDocument();
      expect(sent).toHaveLength(3);
      expect(screen.queryByRole("button", TRY_AGAIN)).not.toBeInTheDocument();
    },
  );

  it("says that it is working, and offers nothing yet", async () => {
    server.use(
      http.post(CONFIRM_URL, async () => {
        await delay("infinite");
      }),
    );
    renderPanel(TOKEN);

    expect(await title("Changing your email address…")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("sends nothing when the link carries no token", async () => {
    // No handler is declared: a request would fail the test.
    const { container } = renderPanel("");

    expect(await title("This link is not valid")).toBeInTheDocument();
    expect(screen.getByRole("link", LOGIN)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
