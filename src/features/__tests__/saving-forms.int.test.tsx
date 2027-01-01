import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactElement } from "react";

import ChangeEmailForm from "@/features/auth/components/ChangeEmailForm";
import ChangePasswordForm from "@/features/auth/components/ChangePasswordForm";
import EndSessionDialog from "@/features/auth/components/EndSessionDialog";
import ForgotPasswordForm from "@/features/auth/components/ForgotPasswordForm";
import LoginForm from "@/features/auth/components/LoginForm";
import RegisterForm from "@/features/auth/components/RegisterForm";
import ResetPasswordForm from "@/features/auth/components/ResetPasswordForm";
import MetricCategoryForm from "@/features/metric-categories/components/MetricCategoryForm";
import MetricLogForm from "@/features/metric-logs/components/LogForm";
import MetricSettingsForm from "@/features/metric-settings/components/MetricSettingsForm";
import MetricForm from "@/features/metrics/components/MetricForm";
import ChangeRoleDialog from "@/features/organizations/components/ChangeRoleDialog";
import InviteMemberForm from "@/features/organizations/components/InviteMemberForm";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), refresh: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

/**
 * What every form does while it saves (#385, ADR-0081). Its button ignores another press and its
 * fields stay open, because a browser takes the focus off a control that becomes `disabled`. That
 * the focus stays is checked in `cypress/e2e/{public,stack}/form-focus.cy.ts`: jsdom never drops it.
 */

const REFUSAL = "Not now";
const PASSWORD = "a-long-password";
const EMAIL = "someone@example.com";
const TYPED_LATER = "7";
const METRIC_ID = "11111111-1111-4111-8111-111111111111";
const TIMESTAMP = "2026-02-18T08:00:00.000Z";
const PASSWORD_PAIR = { password: PASSWORD, passwordConfirmation: PASSWORD };

type FormCase = {
  form: string;
  element: ReactElement;
  /** By the field's `name`. The last one is typed into again while the form saves. */
  fields: Record<string, string>;
  /** Pressed first, for a field that only one choice shows. */
  choice?: string;
  /** Whether it can be too long for a phone, and so shows its refusal above its buttons (#406). */
  isLong?: boolean;
};

const FORMS: FormCase[] = [
  { form: "login", element: <LoginForm />, fields: { email: EMAIL, password: PASSWORD } },
  {
    form: "register",
    element: <RegisterForm />,
    fields: { ...PASSWORD_PAIR, email: EMAIL, username: "someone" },
  },
  { form: "forgot password", element: <ForgotPasswordForm />, fields: { email: EMAIL } },
  { form: "reset password", element: <ResetPasswordForm token="t" />, fields: PASSWORD_PAIR },
  {
    form: "change password",
    element: <ChangePasswordForm />,
    fields: { ...PASSWORD_PAIR, currentPassword: PASSWORD },
  },
  {
    form: "change email",
    element: <ChangeEmailForm currentEmail="old@example.com" />,
    fields: { currentPassword: PASSWORD, email: EMAIL },
  },
  {
    form: "end session",
    element: (
      <EndSessionDialog target={{ kind: "others" }} onClose={jest.fn()} onEnded={jest.fn()} />
    ),
    fields: { currentPassword: PASSWORD },
  },
  {
    form: "change role",
    element: (
      <ChangeRoleDialog
        target={{
          isOwn: false,
          member: {
            membershipId: "membership-1",
            userId: "user-1",
            username: "someone",
            email: EMAIL,
            role: "member",
            status: "active",
            joinedAt: TIMESTAMP,
          },
        }}
        onClose={jest.fn()}
        onDone={jest.fn()}
      />
    ),
    choice: "Owner",
    fields: { currentPassword: PASSWORD },
  },
  { form: "invite", element: <InviteMemberForm />, fields: { email: EMAIL } },
  {
    form: "new metric",
    isLong: true,
    element: <MetricForm initialMetric={null} onClose={jest.fn()} />,
    fields: { defaultUnit: "h", name: "Sleep" },
  },
  {
    form: "metric",
    isLong: true,
    element: (
      <MetricForm
        initialMetric={{
          id: METRIC_ID,
          name: "Pulse",
          defaultUnit: "bpm",
          description: "",
          isPublic: false,
          originalMetricId: null,
        }}
        onClose={jest.fn()}
      />
    ),
    fields: { name: " rate" },
  },
  {
    form: "new category",
    isLong: true,
    element: <MetricCategoryForm initialCategory={null} onClose={jest.fn()} />,
    fields: { name: "Sport" },
  },
  {
    form: "category",
    isLong: true,
    element: (
      <MetricCategoryForm
        initialCategory={{
          id: "category-1",
          name: "Health",
          color: "#E897A3",
          icon: "x",
          metricCount: 0,
          createdAt: TIMESTAMP,
          updatedAt: TIMESTAMP,
        }}
        onClose={jest.fn()}
      />
    ),
    fields: { name: " care" },
  },
  {
    form: "log",
    isLong: true,
    element: (
      <MetricLogForm
        metricId={METRIC_ID}
        unit="bpm"
        initialLog={{
          id: "log-1",
          metricId: METRIC_ID,
          logValue: 6,
          loggedAt: TIMESTAMP,
          type: "manual",
          createdAt: TIMESTAMP,
          updatedAt: TIMESTAMP,
        }}
        onClose={jest.fn()}
      />
    ),
    fields: { logValue: "1" },
  },
];

const inputNamed = (name: string) => {
  const input = document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  if (!input) throw new Error(`No field is named ${name}.`);
  return input;
};

const submitButton = () => {
  const button = document.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!button) throw new Error("There is no submit button.");
  return button;
};

/** Between the last field and the button that was pressed, so that a phone shows it. */
const expectAboveSave = (message: HTMLElement) => {
  const lastField = [...document.querySelectorAll("form input, form textarea")].at(-1);
  const { DOCUMENT_POSITION_FOLLOWING: AFTER } = Node;
  expect(lastField?.compareDocumentPosition(message)).toBe(AFTER);
  expect(message.compareDocumentPosition(submitButton())).toBe(AFTER);
};

/** Refuses every change, but not before `answer` is called. */
const refuseWhenAsked = () => {
  const sent = jest.fn();
  let answer = () => {};
  const asked = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const refuse = async () => {
    sent();
    await asked;
    return HttpResponse.json({ status: "error", message: REFUSAL }, { status: 400 });
  };
  const none = () =>
    HttpResponse.json({ status: "success", message: "ok", data: { items: [], limit: 15 } });

  server.use(
    http.post("*/api/*", refuse),
    http.put("*/api/*", refuse),
    http.patch("*/api/*", refuse),
    // The metric form asks for namesakes and for categories.
    http.get("/api/proxy/metrics", none),
    http.get("/api/proxy/metric-categories", none),
  );
  return { sent, answer: () => act(async () => answer()) };
};

const expectBusy = (button: HTMLElement) => {
  expect(button).toHaveAttribute("aria-busy", "true");
  expect(button).toHaveAttribute("aria-disabled", "true");
  expect(button).toBeEnabled();
};

describe("A form while it saves", () => {
  it.each(FORMS)(
    "sends one request, and keeps what is typed meanwhile: $form",
    async ({ element, fields, choice, isLong }) => {
      const user = userEvent.setup();
      const { sent, answer } = refuseWhenAsked();
      renderWithProviders(element);
      if (choice) await user.click(await screen.findByRole("radio", { name: choice }));
      for (const [name, value] of Object.entries(fields)) await user.type(inputNamed(name), value);
      await waitFor(() => expect(submitButton()).toBeEnabled());

      await user.click(submitButton());
      await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
      expectBusy(submitButton());
      const last = inputNamed(Object.keys(fields).at(-1) ?? "");
      const before = last.value;
      await user.type(last, `${TYPED_LATER}{Enter}`);
      await user.click(submitButton());

      await answer();
      const refusal = await screen.findByText(REFUSAL);
      if (isLong) expectAboveSave(refusal);
      expect(submitButton()).not.toHaveAttribute("aria-busy", "true");
      expect(last).toHaveValue(
        last.type === "number" ? Number(`${before}${TYPED_LATER}`) : `${before}${TYPED_LATER}`,
      );
      expect(sent).toHaveBeenCalledTimes(1);
    },
  );

  // It has no text field that is always there, so its switch stands in for one.
  it("sends one request, and keeps what is switched meanwhile: settings", async () => {
    const user = userEvent.setup();
    const { sent, answer } = refuseWhenAsked();
    renderWithProviders(
      <MetricSettingsForm metricId={METRIC_ID} initialSettings={null} onClose={jest.fn()} />,
    );
    const onDashboard = screen.getByRole("switch", { name: /show on dashboard/i });
    await waitFor(() => expect(submitButton()).toBeEnabled());

    await user.click(submitButton());
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
    expectBusy(submitButton());
    await user.click(onDashboard);
    await user.click(submitButton());

    await answer();
    expectAboveSave(await screen.findByText(REFUSAL));
    expect(onDashboard).toBeChecked();
    expect(sent).toHaveBeenCalledTimes(1);
  });
});
