import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";
import type { ReactElement } from "react";
import { toast } from "react-hot-toast";

import MetricCategoriesPageClient from "@/app/(app)/metric-categories/_components/MetricCategoriesPageClient";
import MetricListSection from "@/app/(app)/metric-categories/[categoryId]/_components/MetricListSection";
import MetricsPageClient from "@/app/(app)/metrics/_components/MetricsPageClient";
import { MetricDetailProvider } from "@/app/(app)/metrics/[metricId]/_components/MetricDetailContext";
import MetricLogsClient from "@/app/(app)/metrics/[metricId]/logs/_components/MetricLogsClient";
import ChangeEmailForm from "@/features/auth/components/ChangeEmailForm";
import ChangePasswordForm from "@/features/auth/components/ChangePasswordForm";
import EmailVerificationNotice from "@/features/auth/components/EmailVerificationNotice";
import SessionsCard from "@/features/auth/components/SessionsCard";
import { DEFAULT_CATEGORY_LIST_PARAMS } from "@/features/metric-categories/listSearchParams";
import { DEFAULT_METRIC_LOG_LIST_PARAMS } from "@/features/metric-logs/listSearchParams";
import MetricFormDialog from "@/features/metrics/components/MetricFormDialog";
import { DEFAULT_METRIC_LIST_PARAMS } from "@/features/metrics/listSearchParams";
import InviteMemberForm from "@/features/organizations/components/InviteMemberForm";
import MemberList from "@/features/organizations/components/MemberList";
import OrganizationSwitcher from "@/features/organizations/components/OrganizationSwitcher";
import WaitingInvitesCard from "@/features/organizations/components/WaitingInvitesCard";
import { hardNavigate } from "@/lib/hard-navigate";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";
import { Toaster } from "@/ui/Toaster";

/**
 * A change on a page was refused after the user had left it, and nobody told them (#423, ADR-0088).
 * `leave-while-saving.int.test.tsx` checks the same for the dialogs that have an address.
 * `refused-on-a-page.cy.ts` in `cypress/e2e/stack/` checks some of these with the real router.
 */

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  prefetch: jest.fn(),
  back: jest.fn(),
  refresh: jest.fn(),
};

jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ categoryId: "category-1" }),
}));

jest.mock("@/lib/hard-navigate", () => ({ hardNavigate: jest.fn() }));

const METRIC_ID = "11111111-1111-4111-8111-111111111111";
const TIMESTAMP = "2026-02-18T08:00:00.000Z";
const TIMES = { createdAt: TIMESTAMP, updatedAt: TIMESTAMP };
const ELSEWHERE = "/dashboard";
const ORGANIZATION = "/organization";
const REFUSAL = "Not now";
const PASSWORD = "the-current-password";
const PASSWORD_LABEL = "Current password";
const MORE_ACTIONS = "More actions";
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

const CATEGORY = { id: "category-1", name: "Health", color: "#E897A3", icon: "x", metricCount: 1 };
const METRIC = {
  id: METRIC_ID,
  name: "Pulse",
  defaultUnit: "bpm",
  description: null,
  isPublic: false,
  originalMetricId: null,
  category: null,
  logCount: 1,
  goalType: null,
  ...TIMES,
};
const LOG = {
  id: "log-1",
  metricId: METRIC_ID,
  logValue: 6,
  loggedAt: TIMESTAMP,
  type: "manual",
  ...TIMES,
};
const PROFILE = {
  id: "user-1",
  username: "ada",
  email: "ada@example.com",
  isPublicProfile: true,
  emailVerifiedAt: null,
};
const session = (id: string, isCurrent: boolean) => ({
  id,
  isCurrent,
  startedAt: TIMESTAMP,
  lastUsedAt: TIMESTAMP,
  userAgent: CHROME,
});
const organization = (organizationId: string, name: string, isCurrent: boolean) => ({
  organizationId,
  name,
  slug: organizationId,
  role: "member",
  joinedAt: TIMESTAMP,
  isCurrent,
});

const SAM = "sam@example.com";
const INVITE = {
  inviteId: "invite-1",
  email: SAM,
  role: "member",
  invitedBy: { userId: "user-1", username: "ada" },
  createdAt: TIMESTAMP,
  expiresAt: TIMESTAMP,
};

const MEMBER = {
  membershipId: "membership-2",
  userId: "user-2",
  username: "sam",
  email: SAM,
  role: "member",
  status: "active",
  joinedAt: TIMESTAMP,
};

const answer = (data: unknown) => HttpResponse.json({ status: "success", message: "ok", data });
const listOf = (item: unknown) => () =>
  answer({ items: [item], nextCursor: null, limit: 20, totalCount: 1 });

type User = ReturnType<typeof userEvent.setup>;
type Change = {
  change: string;
  address: string;
  element: ReactElement;
  /** Everything up to the press that sends the change. */
  start: (user: User) => Promise<void>;
  /** The message, up to the reason. */
  told: string;
  /** The status of a refusal, when a 400 means something of its own. */
  refused?: number;
};

const press = async (user: User, name: string | RegExp) =>
  user.click(await screen.findByRole("button", { name }));
const deleteCard = async (user: User) => {
  // Both the table and the cards are drawn, and only a card can be deleted.
  await press(user, MORE_ACTIONS);
  await press(user, "Delete");
};
const endSessions = (button: string | RegExp, submit: string) => async (user: User) => {
  await press(user, button);
  const dialog = within(await screen.findByRole("dialog"));
  await user.type(dialog.getByLabelText(PASSWORD_LABEL), PASSWORD);
  await user.click(dialog.getByRole("button", { name: submit }));
};

const HEADER = { ...METRIC, description: "", category: null };

/** A refusal is told in the message, whether or not the user is still there. */
const IN_A_LIST: Change[] = [
  {
    change: "deletes a metric in the list",
    address: "/metrics",
    element: <MetricsPageClient initialParams={DEFAULT_METRIC_LIST_PARAMS} />,
    start: deleteCard,
    told: 'The metric "Pulse" was not deleted.',
  },
  {
    change: "deletes a metric in the list of its category",
    address: "/metric-categories/category-1",
    element: <MetricListSection initialParams={DEFAULT_METRIC_LIST_PARAMS} />,
    start: deleteCard,
    told: 'The metric "Pulse" was not deleted.',
  },
  {
    change: "deletes a category in the list",
    address: "/metric-categories",
    element: <MetricCategoriesPageClient initialParams={DEFAULT_CATEGORY_LIST_PARAMS} />,
    start: deleteCard,
    told: 'The category "Health" was not deleted.',
  },
  {
    change: "deletes a log in the list",
    address: `/metrics/${METRIC_ID}/logs`,
    element: (
      <MetricDetailProvider value={{ metricId: METRIC_ID, header: HEADER, settings: null }}>
        <MetricLogsClient initialParams={DEFAULT_METRIC_LOG_LIST_PARAMS} />
      </MetricDetailProvider>
    ),
    start: deleteCard,
    told: "The log was not deleted.",
  },
];

/** The form shows a refusal itself while the user is there. */
const IN_A_FORM: Change[] = [
  {
    change: "changes the password",
    address: "/account",
    element: <ChangePasswordForm />,
    start: async (user) => {
      await user.type(screen.getByLabelText(PASSWORD_LABEL), PASSWORD);
      await user.type(screen.getByLabelText("New password"), "another-password");
      await user.type(screen.getByLabelText("Confirm new password"), "another-password");
      await press(user, "Change password");
    },
    told: "The password was not changed.",
  },
  {
    change: "ends one session",
    address: "/account",
    element: <SessionsCard signOut={null} />,
    start: endSessions(/^End session: Chrome on Mac/, "End session"),
    told: "The session in Chrome on Mac was not ended.",
  },
  {
    change: "asks to change the email address",
    address: "/account",
    element: <ChangeEmailForm currentEmail="old@example.com" />,
    start: async (user) => {
      await user.type(screen.getByLabelText("New email address"), "new@example.com");
      await user.type(screen.getByLabelText(PASSWORD_LABEL), PASSWORD);
      await press(user, "Change email address");
    },
    told: "The email address was not changed.",
  },
  {
    change: "ends all other sessions",
    address: "/account",
    element: <SessionsCard signOut={null} />,
    start: endSessions("End all other sessions", "End all other sessions"),
    told: "Your other sessions were not ended.",
  },
  {
    change: "asks for a new link to confirm the email address",
    address: "/account",
    element: <EmailVerificationNotice />,
    start: (user) => press(user, "Send a new link"),
    told: "The link to confirm your email address was not sent.",
  },
  {
    change: "invites someone",
    address: ORGANIZATION,
    element: <InviteMemberForm />,
    start: async (user) => {
      await user.type(screen.getByLabelText("Email"), SAM);
      await press(user, "Send invitation");
    },
    told: "The invitation to sam@example.com was not sent.",
  },
  {
    change: "cancels an invite",
    address: ORGANIZATION,
    element: <WaitingInvitesCard />,
    start: async (user) => {
      await press(user, "Cancel invite to sam@example.com");
      const dialog = within(await screen.findByRole("dialog"));
      await user.click(dialog.getByRole("button", { name: "Cancel invite" }));
    },
    told: "The invite to sam@example.com was not cancelled.",
  },
  {
    change: "changes a member's role",
    address: ORGANIZATION,
    element: <MemberList ownUserId="user-1" canManage />,
    start: async (user) => {
      await press(user, "Change role: sam");
      const dialog = within(await screen.findByRole("dialog"));
      await user.click(dialog.getByRole("radio", { name: "Admin" }));
      await user.click(dialog.getByRole("button", { name: "Change role" }));
    },
    told: "The role of sam was not changed.",
  },
  {
    change: "removes a member",
    address: ORGANIZATION,
    element: <MemberList ownUserId="user-1" canManage />,
    start: async (user) => {
      await press(user, "Remove: sam");
      const dialog = within(await screen.findByRole("dialog"));
      await user.click(dialog.getByRole("button", { name: "Remove" }));
    },
    told: "sam was not removed.",
  },
  {
    change: "switches organization",
    address: ORGANIZATION,
    element: <OrganizationSwitcher />,
    start: (user) => press(user, "Switch to Acme"),
    told: 'The switch to "Acme" was not made.',
  },
  {
    change: "leaves an organization",
    address: ORGANIZATION,
    element: <OrganizationSwitcher canLeave />,
    start: async (user) => {
      await press(user, "Leave Home");
      const dialog = within(await screen.findByRole("dialog"));
      await user.click(dialog.getByRole("button", { name: "Leave" }));
    },
    told: '"Home" was not left.',
    // A 400 is for the only owner, who gets other words.
    refused: 429,
  },
  {
    change: "creates a category in the metric form",
    address: "/metrics/new",
    element: <MetricFormDialog initialMetric={null} />,
    start: async (user) => {
      await user.type(await screen.findByRole("combobox"), "Sport");
      await user.click(await screen.findByRole("option", { name: 'Create "Sport"' }));
    },
    told: 'The category "Sport" was not saved.',
  },
];

type Answer = { status: number; body: object };
const REFUSED: Answer = { status: 400, body: { status: "error", message: REFUSAL } };

/** Takes every change, but answers only when `respond` is called. */
const answerWhenAsked = (refused = REFUSED.status) => {
  const sent = jest.fn();
  const waiting: ((answer: Answer) => void)[] = [];
  const change = async () => {
    sent();
    const { status, body } = await new Promise<Answer>((resolve) => waiting.push(resolve));
    return HttpResponse.json(body, { status });
  };

  server.use(
    http.post("*/api/*", change),
    http.patch("*/api/*", change),
    http.delete("*/api/*", change),
    http.get("/api/proxy/metrics", listOf(METRIC)),
    http.get("/api/proxy/metric-categories", listOf(CATEGORY)),
    http.get("/api/proxy/metric-logs", listOf(LOG)),
    http.get("/api/proxy/auth/profile", () => answer(PROFILE)),
    http.get("/api/proxy/auth/sessions", () =>
      answer({ sessions: [session("own", true), session("other", false)] }),
    ),
    http.get("/api/proxy/organizations/:id/members", () =>
      answer({ members: [MEMBER], nextCursor: null }),
    ),
    http.get("/api/proxy/organizations/:id/invites", () =>
      answer({ invites: [INVITE], nextCursor: null }),
    ),
    http.get("/api/proxy/organizations", () =>
      answer({
        organizations: [organization("home", "Home", true), organization("acme", "Acme", false)],
      }),
    ),
  );
  const respond = (reply: Answer = { ...REFUSED, status: refused }) =>
    act(async () => waiting.shift()?.(reply));
  return { sent, respond };
};

const open = async ({ address, element, start, refused }: Change) => {
  window.history.replaceState({}, "", address);
  const user = userEvent.setup();
  const { sent, respond } = answerWhenAsked(refused);
  // The app has it outside the page, so it is there when the page is not.
  const { container } = render(<Toaster />);
  const messages = within(container);
  const { unmount } = renderWithProviders(<main>{element}</main>);
  await start(user);
  await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));

  /** What the router does when it goes to another page. */
  const leave = () => {
    window.history.replaceState({}, "", ELSEWHERE);
    unmount();
  };
  return { user, sent, respond, leave, messages };
};

const WHO = "Someone who $change";

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  window.history.replaceState({}, "", "/");
  act(() => toast.remove());
  jest.restoreAllMocks();
});

describe.each([...IN_A_LIST, ...IN_A_FORM])(WHO, (change) => {
  it("is told a refusal on the page they went to", async () => {
    const { leave, respond, messages } = await open(change);
    leave();
    await respond();

    expect(await messages.findByRole("alert")).toHaveTextContent(`${change.told} ${REFUSAL}`);
    expect(await axe(document.body)).toHaveNoViolations();
  });
});

describe.each(IN_A_LIST)(WHO, (change) => {
  it("is told a refusal in the message while they are still there", async () => {
    const { respond, messages } = await open(change);
    await respond();

    expect(await messages.findByRole("alert")).toHaveTextContent(`${change.told} ${REFUSAL}`);
    // In one place only, and what was not deleted is still there.
    expect(screen.getAllByText(new RegExp(REFUSAL))).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^(More|Hide) actions$/ })).toBeInTheDocument();
    expect(await axe(document.body)).toHaveNoViolations();
  });

  it("does not see the old message while they try again", async () => {
    const { user, sent, respond, messages } = await open(change);
    await respond();
    expect(await messages.findByRole("alert")).toBeInTheDocument();

    await press(user, "Delete");
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(messages.queryByRole("alert")).not.toBeInTheDocument());

    await respond();
    expect(await messages.findByRole("alert")).toHaveTextContent(change.told);
  });
});

// A guard: this worked before #423 too.
describe.each(IN_A_FORM)(WHO, (change) => {
  it("sees a refusal in the form while they are still there, and no message", async () => {
    const { respond, messages } = await open(change);
    await respond();

    expect(await screen.findByText(REFUSAL)).toBeInTheDocument();
    expect(messages.queryByRole("alert")).not.toBeInTheDocument();
    expect(await axe(document.body)).toHaveNoViolations();
  });
});

// The reason is in the field's list, which is closed or about another text by then.
describe("Someone who creates a category and goes on in the form", () => {
  const change = IN_A_FORM[IN_A_FORM.length - 1];

  it.each<[string, (user: User) => Promise<void>]>([
    ["the next field", (user) => user.click(screen.getByLabelText(/^Default unit/i))],
    [
      "another text",
      async (user) => {
        await user.type(screen.getByRole("combobox"), "s");
        // The search for the new text is done. Until then the list has no options.
        await screen.findByRole("option", { name: "Creating…" });
      },
    ],
  ])("is told a refusal in the message when they are at %s", async (_where, goOn) => {
    const { user, respond, messages } = await open(change);
    await goOn(user);
    await respond();

    expect(await messages.findByRole("alert")).toHaveTextContent(`${change.told} ${REFUSAL}`);
    expect(await axe(document.body)).toHaveNoViolations();
  });
});

// #428
describe("Someone who left the page while they were leaving an organization", () => {
  const change = IN_A_FORM.find(({ change: name }) => name === "leaves an organization") as Change;

  it("is not told that they did not leave when an earlier try may have done it", async () => {
    const { user, sent, respond, leave, messages } = await open(change);
    await respond({ status: 502, body: {} });
    const dialog = within(screen.getByRole("dialog"));
    await user.click(await dialog.findByRole("button", { name: "Leave" }));
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
    leave();
    await respond();

    expect(await messages.findByRole("alert")).toHaveTextContent(new RegExp(`^${REFUSAL}`));
  });

  it("is told in the app's words that they are the only owner, also at a second try", async () => {
    const { user, sent, respond, leave, messages } = await open(change);
    await respond({ status: 502, body: {} });
    const dialog = within(screen.getByRole("dialog"));
    await user.click(await dialog.findByRole("button", { name: "Leave" }));
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
    leave();
    await respond({ status: 400, body: { message: "The last owner cannot leave" } });

    expect(await messages.findByRole("alert")).toHaveTextContent(
      `${change.told} You are the only owner.`,
    );
  });

  it("gets the Organization page when another organization was open, and no message", async () => {
    const { leave, respond, messages } = await open(change);
    leave();
    await respond({ status: 403, body: { message: "Forbidden" } });

    await waitFor(() => expect(hardNavigate).toHaveBeenCalledWith("/organization?notLeft=1"));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(messages.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Someone who left", () => {
  const [password, endOne] = IN_A_FORM;

  it("is told which password was wrong, in the words of the form", async () => {
    const { leave, respond, messages } = await open(password);
    leave();
    const errors = [{ field: "currentPassword", message: "Current password is incorrect" }];
    await respond({ status: 400, body: { message: "Validation failed", errors } });

    const alert = await messages.findByRole("alert");
    expect(alert).toHaveTextContent(`${password.told} Current password is incorrect`);
    expect(alert).not.toHaveTextContent("Validation failed");
  });

  it("is not told that the password was not changed when nobody knows", async () => {
    const { leave, respond, messages } = await open(password);
    leave();
    await respond({ status: 502, body: {} });

    expect(await messages.findByRole("alert")).toHaveTextContent(
      "The password may not have been changed.",
    );
  });

  // A guard too.
  it("is told nothing about a session that had already ended", async () => {
    const { leave, respond, messages } = await open(endOne);
    leave();
    await respond({ status: 404, body: { message: "Not found" } });
    // A refusal is told in the same turn as its answer, so it would be here by now.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(messages.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not see the old message after coming back and trying again", async () => {
    const { leave, respond, messages } = await open(password);
    leave();
    await respond();
    expect(await messages.findByRole("alert")).toBeInTheDocument();

    window.history.replaceState({}, "", password.address);
    renderWithProviders(<main>{password.element}</main>);
    await password.start(userEvent.setup());

    await waitFor(() => expect(messages.queryByRole("alert")).not.toBeInTheDocument());
  });
});
