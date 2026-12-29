import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";
import { toast } from "react-hot-toast";

import LoginForm from "@/features/auth/components/LoginForm";
import { hardReplace } from "@/lib/hard-navigate";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

let mockSearchParams = new URLSearchParams();

jest.mock("next/navigation", () => ({ useSearchParams: () => mockSearchParams }));

// Where signing in leads is a full page load. What that is for, the router's stored answers and the
// tab's history, only a browser has: `cypress/e2e/stack/sign-in-leads-on.cy.ts` (#427, #410).
jest.mock("@/lib/hard-navigate", () => ({ hardReplace: jest.fn() }));
const mockHardReplace = jest.mocked(hardReplace);

const LOGIN_ENDPOINT = "/api/proxy/auth/login";
const TEST_EMAIL = "john@example.com";
const FIXTURE_TIMESTAMP = "2026-01-01T00:00:00.000Z";

describe("LoginForm integration", () => {
  it("declares the post method in its markup", () => {
    renderWithProviders(<LoginForm />);
    // Every form declares POST, whatever the state of the page's scripts (ADR-0058).
    expect(document.querySelector("form")).toHaveAttribute("method", "post");
  });

  it("titles the page with its one h1", () => {
    renderWithProviders(<LoginForm />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Login" })).toBeInTheDocument();
  });

  beforeEach(() => {
    mockHardReplace.mockReset();
    mockSearchParams = new URLSearchParams();
    window.history.replaceState(null, "", "/login");
  });

  // Sign-out lands here with a full document load (S-19, #264), which drops the toast it used to
  // show before navigating, so this page shows it.
  describe("after sign-out", () => {
    afterEach(() => jest.restoreAllMocks());

    it("says the user signed out, once, and drops the flag from the address", () => {
      const success = jest.spyOn(toast, "success");
      mockSearchParams = new URLSearchParams("signedOut=1");
      window.history.replaceState(null, "", "/login?signedOut=1&returnUrl=%2Fmetrics");

      renderWithProviders(<LoginForm />, { reactStrictMode: true });

      expect(success).toHaveBeenCalledWith("Logged out successfully", { id: "signed-out" });
      // Strict Mode runs the effect twice; the fixed id is what keeps it to one toast.
      expect(new Set(success.mock.calls.map(([, options]) => options?.id))).toEqual(
        new Set(["signed-out"]),
      );
      expect(window.location.pathname).toBe("/login");
      expect(window.location.search).toBe("?returnUrl=%2Fmetrics");
    });

    it("says nothing on an ordinary visit", () => {
      const success = jest.spyOn(toast, "success");

      renderWithProviders(<LoginForm />);

      expect(success).not.toHaveBeenCalled();
      expect(window.location.search).toBe("");
    });
  });

  // #426, ADR-0091: `/api/auth/revive` leads here when the user is no longer in the organization.
  it("says that the membership ended, and drops the flag from the address", async () => {
    mockSearchParams = new URLSearchParams("membershipEnded=1");
    window.history.replaceState(null, "", "/login?membershipEnded=1");

    const { container, rerender } = renderWithProviders(<LoginForm />, { reactStrictMode: true });
    expect(window.location.search).toBe("");
    // Next's hook follows the address.
    mockSearchParams = new URLSearchParams();
    rerender(<LoginForm />);

    expect(
      screen.getByText(
        "You are no longer a member of the organization you had open. Sign in again to go on.",
      ),
    ).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("submits valid credentials, and redirects to dashboard", async () => {
    const user = userEvent.setup();
    const loginPayloadSpy = jest.fn();
    const email = TEST_EMAIL;

    server.use(
      http.post(LOGIN_ENDPOINT, async ({ request }) => {
        const body = await request.json();
        loginPayloadSpy(body);

        return HttpResponse.json({
          status: "success",
          message: "Login success",
          data: {
            user: {
              id: "user-1",
              username: "john",
              email,
              isPublicProfile: true,
              createdAt: FIXTURE_TIMESTAMP,
              updatedAt: FIXTURE_TIMESTAMP,
            },
          },
        });
      }),
    );

    renderWithProviders(<LoginForm />);

    await user.type(screen.getByLabelText(/email/i), email);
    await user.type(screen.getByPlaceholderText(/enter your password/i), "password123");
    await user.click(screen.getByRole("button", { name: /login/i }));

    await waitFor(() => {
      expect(mockHardReplace).toHaveBeenCalledWith("/dashboard");
    });

    expect(loginPayloadSpy).toHaveBeenCalledWith({
      email,
      password: "password123",
    });
  });

  it.each([
    ["the page that asked for the sign-in", "/metrics?sort=name", "/metrics?sort=name"],
    ["the dashboard when the address is another site's", "//evil.test", "/dashboard"],
  ])("leads to %s", async (_label, returnUrl, target) => {
    const user = userEvent.setup();
    mockSearchParams = new URLSearchParams({ returnUrl });
    server.use(http.post(LOGIN_ENDPOINT, () => HttpResponse.json({ status: "success", data: {} })));
    renderWithProviders(<LoginForm />);

    await user.type(screen.getByLabelText(/email/i), TEST_EMAIL);
    await user.type(screen.getByPlaceholderText(/enter your password/i), "password123");
    await user.click(screen.getByRole("button", { name: /login/i }));

    await waitFor(() => expect(mockHardReplace).toHaveBeenCalledTimes(1));
    expect(mockHardReplace).toHaveBeenCalledWith(target);
  });

  // The form is still on the screen until the next page has loaded.
  it("sends nothing more when its button is pressed again after a sign-in that worked", async () => {
    const user = userEvent.setup();
    const sent = jest.fn();
    server.use(
      http.post(LOGIN_ENDPOINT, () => {
        sent();
        return HttpResponse.json({ status: "success", data: {} });
      }),
    );
    const { container } = renderWithProviders(<LoginForm />);

    await user.type(screen.getByLabelText(/email/i), TEST_EMAIL);
    await user.type(screen.getByPlaceholderText(/enter your password/i), "password123");
    await user.click(screen.getByRole("button", { name: /login/i }));
    await waitFor(() => expect(mockHardReplace).toHaveBeenCalledTimes(1));

    const button = screen.getByRole("button", { name: /login/i });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveTextContent("Logging In...");
    await user.click(button);
    await user.type(screen.getByLabelText(/email/i), "{enter}");

    expect(sent).toHaveBeenCalledTimes(1);
    expect(mockHardReplace).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();
  });

  // The proxy answers 502 when the backend reports success without a token it
  // can store (ADR-0025). The form has to treat that as a failed sign-in.
  it("shows an error and does not redirect when the proxy could not start the session", async () => {
    const user = userEvent.setup();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.post(LOGIN_ENDPOINT, () =>
          HttpResponse.json({ error: "The session could not be started." }, { status: 502 }),
        ),
      );

      renderWithProviders(<LoginForm />);

      await user.type(screen.getByLabelText(/email/i), TEST_EMAIL);
      await user.type(screen.getByPlaceholderText(/enter your password/i), "password123");
      await user.click(screen.getByRole("button", { name: /login/i }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(mockHardReplace).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("shows error feedback and does not redirect when login fails", async () => {
    const user = userEvent.setup();
    const email = TEST_EMAIL;
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.post(LOGIN_ENDPOINT, () =>
          HttpResponse.json(
            {
              status: "fail",
              message: "Invalid credentials",
              data: null,
            },
            { status: 401 },
          ),
        ),
      );

      renderWithProviders(<LoginForm />);

      await user.type(screen.getByLabelText(/email/i), email);
      await user.type(screen.getByPlaceholderText(/enter your password/i), "wrong-password");
      await user.click(screen.getByRole("button", { name: /login/i }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(mockHardReplace).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  /**
   * These assert the *text*, not merely that an alert appeared. The bug they
   * cover passed a test that only checked for `role="alert"`: `auth.api.ts`
   * flattened the Axios error into a plain `Error`, the form normalized it a
   * second time, and every failure — wrong password, rate limit, 500 — rendered
   * as "We couldn't reach the server. Check your connection and try again."
   */
  describe("error messages reflect what actually happened", () => {
    const submit = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.type(screen.getByLabelText(/email/i), TEST_EMAIL);
      await user.type(screen.getByPlaceholderText(/enter your password/i), "some-password");
      await user.click(screen.getByRole("button", { name: /login/i }));
    };

    const CONNECTION_COPY = /couldn't reach the server/i;

    it("tells a rate-limited user to wait, not to check their connection", async () => {
      const user = userEvent.setup();
      const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

      try {
        server.use(
          http.post(LOGIN_ENDPOINT, () =>
            HttpResponse.json(
              { status: "fail", message: "Too many requests, please try again later." },
              { status: 429 },
            ),
          ),
        );

        renderWithProviders(<LoginForm />);
        await submit(user);

        // The backend's own wording, not ours. Our "Too many attempts" copy is
        // now a fallback for when the server says nothing, so a specific server
        // message wins — which is the point of the change. Either sentence
        // satisfies what this test is actually about: telling the user to wait.
        const alert = await screen.findByRole("alert");
        expect(alert).toHaveTextContent(/too many requests, please try again later/i);
        expect(alert).not.toHaveTextContent(CONNECTION_COPY);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // AC-6. This test used to assert only that the copy was not the connection
    // message, with a comment explaining that the 401 mapping said "Your session
    // expired" — wrong for a login form — and that it was logged as a separate
    // finding. This is that finding closed, so the assertion is now exact.
    it("shows the reason the credential was rejected", async () => {
      const user = userEvent.setup();
      const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

      try {
        server.use(
          http.post(LOGIN_ENDPOINT, () =>
            HttpResponse.json(
              { status: "fail", message: "Invalid email or password" },
              { status: 401 },
            ),
          ),
        );

        renderWithProviders(<LoginForm />);
        await submit(user);

        const alert = await screen.findByRole("alert");
        expect(alert).toHaveTextContent(/invalid email or password/i);
        expect(alert).not.toHaveTextContent(/session expired/i);
        expect(alert).not.toHaveTextContent(CONNECTION_COPY);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it("says something went wrong on our side for a 500", async () => {
      const user = userEvent.setup();
      const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

      try {
        server.use(http.post(LOGIN_ENDPOINT, () => new HttpResponse(null, { status: 500 })));

        renderWithProviders(<LoginForm />);
        await submit(user);

        const alert = await screen.findByRole("alert");
        expect(alert).toHaveTextContent(/on our side/i);
        expect(alert).not.toHaveTextContent(CONNECTION_COPY);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it("still blames the connection when the request genuinely does not land", async () => {
      // The one case the old copy was right about, kept honest.
      const user = userEvent.setup();
      const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

      try {
        server.use(http.post(LOGIN_ENDPOINT, () => HttpResponse.error()));

        renderWithProviders(<LoginForm />);
        await submit(user);

        expect(await screen.findByRole("alert")).toHaveTextContent(CONNECTION_COPY);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  it("has no critical accessibility violations on initial render", async () => {
    const { container } = renderWithProviders(<LoginForm />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});
