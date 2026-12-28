import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import { ZodMessages } from "@/constants/zod-messages";
import RegisterForm from "@/features/auth/components/RegisterForm";
import { hardReplace } from "@/lib/hard-navigate";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("returnUrl=/metrics"),
}));

// A full page load, as after signing in: see `LoginForm.int.test.tsx`.
jest.mock("@/lib/hard-navigate", () => ({ hardReplace: jest.fn() }));
const mockHardReplace = jest.mocked(hardReplace);

const REGISTER_ENDPOINT = "/api/proxy/auth/register";
const TEST_EMAIL = "john@example.com";
const FIXTURE_TIMESTAMP = "2026-01-01T00:00:00.000Z";

describe("RegisterForm integration", () => {
  it("declares the post method in its markup", () => {
    renderWithProviders(<RegisterForm />);
    // Every form declares POST, whatever the state of the page's scripts (ADR-0058).
    expect(document.querySelector("form")).toHaveAttribute("method", "post");
  });

  it("titles the page with its one h1", () => {
    renderWithProviders(<RegisterForm />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Register" })).toBeInTheDocument();
  });

  beforeEach(() => {
    mockHardReplace.mockReset();
  });

  it("submits valid registration data, and redirects to return URL", async () => {
    const user = userEvent.setup();
    const registerPayloadSpy = jest.fn();

    server.use(
      http.post(REGISTER_ENDPOINT, async ({ request }) => {
        const body = await request.json();
        registerPayloadSpy(body);

        return HttpResponse.json({
          status: "success",
          message: "Register success",
          data: {
            user: {
              id: "user-1",
              username: "john",
              email: TEST_EMAIL,
              isPublicProfile: true,
              createdAt: FIXTURE_TIMESTAMP,
              updatedAt: FIXTURE_TIMESTAMP,
            },
          },
        });
      }),
    );

    renderWithProviders(<RegisterForm />);

    await user.type(screen.getByLabelText(/username/i), "john");
    await user.type(screen.getByLabelText(/email/i), TEST_EMAIL);
    await user.type(screen.getByPlaceholderText(/enter your password/i), "password123");
    await user.type(screen.getByPlaceholderText(/confirm your password/i), "password123");
    await user.click(screen.getByRole("button", { name: /register/i }));

    await waitFor(() => {
      expect(mockHardReplace).toHaveBeenCalledWith("/metrics");
    });

    // Exactly the contract's RegisterRequest keys: no `role` (#303).
    expect(registerPayloadSpy).toHaveBeenCalledWith({
      username: "john",
      email: TEST_EMAIL,
      password: "password123",
      passwordConfirmation: "password123",
      isPublicProfile: true,
    });
  });

  // The form is still on the screen until the next page has loaded.
  it("sends nothing more when its button is pressed again after a registration that worked", async () => {
    const user = userEvent.setup();
    const sent = jest.fn();
    server.use(
      http.post(REGISTER_ENDPOINT, () => {
        sent();
        return HttpResponse.json({ status: "success", data: {} }, { status: 201 });
      }),
    );
    const { container } = renderWithProviders(<RegisterForm />);

    await user.type(screen.getByLabelText(/username/i), "john");
    await user.type(screen.getByLabelText(/email/i), TEST_EMAIL);
    await user.type(screen.getByPlaceholderText(/enter your password/i), "password123");
    await user.type(screen.getByPlaceholderText(/confirm your password/i), "password123");
    await user.click(screen.getByRole("button", { name: /register/i }));
    await waitFor(() => expect(mockHardReplace).toHaveBeenCalledTimes(1));

    const button = screen.getByRole("button", { name: /register/i });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveTextContent("Registering...");
    await user.click(button);
    await user.type(screen.getByLabelText(/email/i), "{enter}");

    expect(sent).toHaveBeenCalledTimes(1);
    expect(mockHardReplace).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows mismatch validation and keeps submit disabled", async () => {
    const user = userEvent.setup();

    renderWithProviders(<RegisterForm />);

    await user.type(screen.getByLabelText(/username/i), "john");
    await user.type(screen.getByLabelText(/email/i), TEST_EMAIL);
    await user.type(screen.getByPlaceholderText(/enter your password/i), "password123");
    await user.type(screen.getByPlaceholderText(/confirm your password/i), "password321");

    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /register/i })).toBeDisabled();
  });

  // The client checks the backend's username rule, so a name the backend would refuse is
  // caught in the form (audit 2026-11-28, S-32, #267).
  it("shows the username rule and sends nothing when the username has a space", async () => {
    const user = userEvent.setup();
    const registerSpy = jest.fn();

    server.use(
      http.post(REGISTER_ENDPOINT, () => {
        registerSpy();
        return HttpResponse.json({}, { status: 500 });
      }),
    );

    renderWithProviders(<RegisterForm />);

    const username = screen.getByLabelText(/username/i);
    await user.type(username, "john doe");
    await user.type(screen.getByLabelText(/email/i), TEST_EMAIL);
    await user.type(screen.getByPlaceholderText(/enter your password/i), "password123");
    await user.type(screen.getByPlaceholderText(/confirm your password/i), "password123");

    expect(await screen.findByText(ZodMessages.user.usernameCharacters)).toBeInTheDocument();
    expect(username).toHaveAccessibleDescription(ZodMessages.user.usernameCharacters);

    const submit = screen.getByRole("button", { name: /register/i });
    expect(submit).toBeDisabled();
    await user.click(submit);
    expect(registerSpy).not.toHaveBeenCalled();
  });

  // The backend takes at most 72 bytes of password, bcrypt's limit, so the form says so before
  // sending (#299).
  it("shows the password limit and sends nothing when the password is 73 characters", async () => {
    const user = userEvent.setup();
    const registerSpy = jest.fn();

    server.use(
      http.post(REGISTER_ENDPOINT, () => {
        registerSpy();
        return HttpResponse.json({}, { status: 500 });
      }),
    );

    renderWithProviders(<RegisterForm />);

    await user.type(screen.getByLabelText(/username/i), "john");
    await user.type(screen.getByLabelText(/email/i), TEST_EMAIL);
    const password = screen.getByPlaceholderText(/enter your password/i);
    await user.click(password);
    await user.paste("a".repeat(73));
    await user.click(screen.getByPlaceholderText(/confirm your password/i));
    await user.paste("a".repeat(73));

    expect(await screen.findByText(ZodMessages.user.passwordMax)).toBeInTheDocument();
    expect(password).toHaveAccessibleDescription(ZodMessages.user.passwordMax);

    const submit = screen.getByRole("button", { name: /register/i });
    expect(submit).toBeDisabled();
    await user.click(submit);
    expect(registerSpy).not.toHaveBeenCalled();
  });

  // The proxy answers 502 when the backend reports success without a token it
  // can store (ADR-0025). The form has to treat that as a failed sign-in.
  it("shows an error and does not redirect when the proxy could not start the session", async () => {
    const user = userEvent.setup();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.post(REGISTER_ENDPOINT, () =>
          HttpResponse.json({ error: "The session could not be started." }, { status: 502 }),
        ),
      );

      renderWithProviders(<RegisterForm />);

      await user.type(screen.getByLabelText(/username/i), "john");
      await user.type(screen.getByLabelText(/email/i), TEST_EMAIL);
      await user.type(screen.getByPlaceholderText(/enter your password/i), "password123");
      await user.type(screen.getByPlaceholderText(/confirm your password/i), "password123");
      await user.click(screen.getByRole("button", { name: /register/i }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(mockHardReplace).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("shows error feedback and does not redirect when register fails", async () => {
    const user = userEvent.setup();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      server.use(
        http.post(REGISTER_ENDPOINT, () =>
          HttpResponse.json(
            {
              status: "fail",
              message: "Email already exists",
              data: null,
            },
            { status: 409 },
          ),
        ),
      );

      renderWithProviders(<RegisterForm />);

      await user.type(screen.getByLabelText(/username/i), "john");
      await user.type(screen.getByLabelText(/email/i), TEST_EMAIL);
      await user.type(screen.getByPlaceholderText(/enter your password/i), "password123");
      await user.type(screen.getByPlaceholderText(/confirm your password/i), "password123");
      await user.click(screen.getByRole("button", { name: /register/i }));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(mockHardReplace).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  /**
   * Same defect as LoginForm: `auth.api.ts` flattened the Axios error, the form
   * normalized the plain `Error` a second time, and every failure rendered as a
   * connection problem. Asserted on the text, since the existing failure test
   * only checks that an alert exists.
   *
   * The body is the one the backend sends for its per-IP registration limit:
   * the message from backend #127, in the error envelope since backend #131.
   * That limit is counted per hour, so a retried 429 would spend the user's
   * remaining attempts: the request must go out exactly once.
   */
  it("reports a rate limit as a rate limit, not a connection failure", async () => {
    const user = userEvent.setup();
    const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    let registerRequests = 0;

    try {
      server.use(
        http.post(REGISTER_ENDPOINT, () => {
          registerRequests += 1;
          return HttpResponse.json(
            { status: "fail", message: "Too many registration attempts, please try again later." },
            { status: 429 },
          );
        }),
      );

      renderWithProviders(<RegisterForm />);

      await user.type(screen.getByLabelText(/username/i), "john");
      await user.type(screen.getByLabelText(/email/i), TEST_EMAIL);
      await user.type(screen.getByPlaceholderText(/enter your password/i), "password123");
      await user.type(screen.getByPlaceholderText(/confirm your password/i), "password123");
      await user.click(screen.getByRole("button", { name: /register/i }));

      // The backend's wording, not ours: a specific server message now wins over
      // the status copy, which is a fallback for when the server says nothing.
      // The wait outlasts axios-retry's backoff, so a regression that retries
      // fails on the request count below rather than on a missing alert.
      const alert = await screen.findByRole("alert", {}, { timeout: 4000 });
      expect(alert).toHaveTextContent(/too many registration attempts, please try again later/i);
      expect(alert).not.toHaveTextContent(/couldn't reach the server/i);
      expect(registerRequests).toBe(1);
    } finally {
      consoleErrorSpy.mockRestore();
    }
    // Above the alert wait, so a missing alert fails on findByRole's message, not a timeout.
  }, 8000);

  it("has no critical accessibility violations on initial render", async () => {
    const { container } = renderWithProviders(<RegisterForm />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});
