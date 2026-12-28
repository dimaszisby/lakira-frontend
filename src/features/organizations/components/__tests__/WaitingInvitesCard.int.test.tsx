import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import InviteMemberForm from "@/features/organizations/components/InviteMemberForm";
import WaitingInvitesCard from "@/features/organizations/components/WaitingInvitesCard";
import type { WaitingInvite } from "@/features/organizations/types";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders, TEST_ORGANIZATION_ID } from "@/src/test-utils/renderWithProviders";
import { formatHuman } from "@/utils/date-io";

// #424: an owner or an admin sees the invites that wait, and cancels one.

const INVITES_URL = `*/organizations/${TEST_ORGANIZATION_ID}/invites`;
const CANCEL_URL = "*/invites/:id";
const SAM = "sam@example.com";
const KIM = "kim@example.com";
const DIALOG = { name: "Cancel this invite?" };
const CANCEL = { name: "Cancel invite" };
const KEEP = { name: "Keep it" };
const NONE = "No invite is waiting.";
const NOT_ALLOWED = "Only owners and admins can do this";
const ALREADY_GONE = `The invite to ${SAM} was already accepted, cancelled or sent again. The list shows what still waits.`;
const SAM_ID = "invite-sam";
const NOT_FOUND = "Invite not found";
const WAS_CANCELLED = /was cancelled/;

const invite = (inviteId: string, email: string, values: Partial<WaitingInvite> = {}) => ({
  inviteId,
  email,
  role: "member" as const,
  invitedBy: { userId: "u-1", username: "ada" },
  createdAt: "2026-12-20T08:15:00.000Z",
  expiresAt: "2026-12-27T08:15:00.000Z",
  ...values,
});

const samInvite = invite(SAM_ID, SAM);
const kimInvite = invite("invite-kim", KIM, { role: "admin" });

const page = (invites: WaitingInvite[], nextCursor: string | null = null) =>
  HttpResponse.json({ status: "success", message: "OK", data: { invites, nextCursor } });
const refused = (status: number, message: string) =>
  HttpResponse.json({ status: "error", message }, { status });

/** A backend that lists what still waits, and records what it was asked. */
const backend = (initial: WaitingInvite[]) => {
  let waiting = initial;
  const listed = jest.fn();
  const cancelled = jest.fn();
  server.use(
    http.get(INVITES_URL, () => {
      listed();
      return page(waiting);
    }),
    http.delete(CANCEL_URL, ({ params }) => {
      cancelled(params.id);
      waiting = waiting.filter(({ inviteId }) => inviteId !== params.id);
      return HttpResponse.json({ status: "success", message: "OK", data: { message: "OK" } });
    }),
  );
  const acceptedElsewhere = (id: string) => {
    waiting = waiting.filter(({ inviteId }) => inviteId !== id);
  };
  return { listed, cancelled, acceptedElsewhere };
};

type User = ReturnType<typeof userEvent.setup>;

const cancelButton = (email: string) =>
  screen.findByRole("button", { name: `Cancel invite to ${email}` });
const openDialog = async (user: User, email: string) => {
  await user.click(await cancelButton(email));
  return screen.findByRole("dialog", DIALOG);
};
const confirm = async (user: User, email: string) => {
  const dialog = await openDialog(user, email);
  await user.click(within(dialog).getByRole("button", CANCEL));
};
const sendTo = async (user: User, email: string) => {
  await user.type(screen.getByLabelText("Email"), email);
  await user.click(screen.getByRole("button", { name: "Send invitation" }));
  await screen.findByText(/^Invitation sent/);
};
const noDialog = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

describe("WaitingInvitesCard", () => {
  describe("listing", () => {
    it("shows each invite with its address, role, sender and expiry", async () => {
      backend([samInvite, kimInvite]);
      const { container } = renderWithProviders(<WaitingInvitesCard />);

      const rows = within(await screen.findByRole("list")).getAllByRole("listitem");
      expect(rows).toHaveLength(2);
      expect(rows[0]).toHaveTextContent(SAM);
      expect(rows[0]).toHaveTextContent("Member, invited by ada");
      expect(rows[0]).toHaveTextContent(
        `Expires ${formatHuman(samInvite.expiresAt, { withTime: true })}`,
      );
      expect(rows[1]).toHaveTextContent(KIM);
      expect(rows[1]).toHaveTextContent("Admin, invited by ada");
      expect(await axe(container)).toHaveNoViolations();
    });

    it("says so when none is waiting", async () => {
      backend([]);
      const { container } = renderWithProviders(<WaitingInvitesCard />);

      expect(await screen.findByText(NONE)).toBeInTheDocument();
      expect(screen.queryByRole("list")).not.toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it("goes on after a short page and an empty one, until there is no next page", async () => {
      const pages: Record<string, [WaitingInvite[], string | null]> = {
        first: [[samInvite], "second"],
        second: [[], "third"],
        third: [[kimInvite], null],
      };
      const asked: string[] = [];
      server.use(
        http.get(INVITES_URL, ({ request }) => {
          const after = new URL(request.url).searchParams.get("after") ?? "first";
          asked.push(after);
          return page(...pages[after]);
        }),
      );
      renderWithProviders(<WaitingInvitesCard />);

      expect(await screen.findByText(KIM)).toBeInTheDocument();
      expect(screen.getByText(SAM)).toBeInTheDocument();
      expect(asked).toEqual(["first", "second", "third"]);
    });

    it("says why it cannot load, and loads when it is tried again", async () => {
      const user = userEvent.setup();
      server.use(http.get(INVITES_URL, () => refused(403, NOT_ALLOWED)));
      const { container } = renderWithProviders(<WaitingInvitesCard />);

      expect(await screen.findByText(NOT_ALLOWED)).toBeInTheDocument();
      expect(screen.queryByText(NONE)).not.toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();

      backend([samInvite]);
      await user.click(screen.getByRole("button", { name: "Try again" }));
      expect(await screen.findByText(SAM)).toBeInTheDocument();
      expect(screen.queryByText(NOT_ALLOWED)).not.toBeInTheDocument();
    });
  });

  describe("after an invite is sent", () => {
    it("shows the new invite", async () => {
      const user = userEvent.setup();
      const waiting = [samInvite];
      server.use(
        http.get(INVITES_URL, () => page(waiting)),
        http.post(INVITES_URL, () => {
          waiting.push(kimInvite);
          return HttpResponse.json({ status: "success", data: {} }, { status: 201 });
        }),
      );
      renderWithProviders(
        <>
          <InviteMemberForm />
          <WaitingInvitesCard />
        </>,
      );
      await screen.findByText(SAM);
      await sendTo(user, KIM);

      expect(await screen.findByText(KIM)).toBeInTheDocument();
    });

    it("shows one entry, the new one, for an address that was waiting already", async () => {
      const user = userEvent.setup();
      let waiting = [samInvite];
      server.use(
        http.get(INVITES_URL, () => page(waiting)),
        http.post(INVITES_URL, () => {
          waiting = [invite("invite-sam-2", SAM, { role: "admin" })];
          return HttpResponse.json({ status: "success", data: {} }, { status: 201 });
        }),
      );
      renderWithProviders(
        <>
          <InviteMemberForm />
          <WaitingInvitesCard />
        </>,
      );
      await screen.findByText(/^Member, invited by/);
      await sendTo(user, SAM);

      expect(await screen.findByText(/^Admin, invited by/)).toBeInTheDocument();
      expect(screen.getAllByText(SAM)).toHaveLength(1);
    });
  });

  describe("cancelling", () => {
    it("asks first, with the focus on the button that changes nothing", async () => {
      const user = userEvent.setup();
      const { cancelled } = backend([samInvite, kimInvite]);
      renderWithProviders(<WaitingInvitesCard />);
      const dialog = await openDialog(user, SAM);

      expect(dialog).toHaveAccessibleDescription(
        `The link sent to ${SAM} will stop working. They won't be told.`,
      );
      await waitFor(() => expect(within(dialog).getByRole("button", KEEP)).toHaveFocus());
      expect(await axe(document.body)).toHaveNoViolations();

      await user.click(within(dialog).getByRole("button", KEEP));
      await noDialog();
      expect(await cancelButton(SAM)).toHaveFocus();
      expect(cancelled).not.toHaveBeenCalled();
    });

    it("takes the invite off the list, says so and moves the focus there", async () => {
      const user = userEvent.setup();
      const { cancelled } = backend([samInvite, kimInvite]);
      const { container } = renderWithProviders(<WaitingInvitesCard />);
      await confirm(user, SAM);

      const outcome = await screen.findByText(
        `The invite to ${SAM} was cancelled. Its link no longer works.`,
      );
      expect(cancelled.mock.calls).toEqual([[SAM_ID]]);
      await noDialog();
      expect(outcome).toHaveFocus();
      expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(1);
      expect(screen.getByText(KIM)).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it("says that none is waiting after the last one", async () => {
      const user = userEvent.setup();
      backend([samInvite]);
      renderWithProviders(<WaitingInvitesCard />);
      await confirm(user, SAM);

      expect(await screen.findByText(NONE)).toBeInTheDocument();
    });

    it("takes the last sentence away when another dialog opens", async () => {
      const user = userEvent.setup();
      backend([samInvite, kimInvite]);
      renderWithProviders(<WaitingInvitesCard />);
      await confirm(user, SAM);
      await screen.findByText(WAS_CANCELLED);

      await openDialog(user, KIM);
      expect(screen.queryByText(WAS_CANCELLED)).not.toBeInTheDocument();
    });

    it("does not say that the link is dead once the same address is invited again", async () => {
      const user = userEvent.setup();
      let waiting = [samInvite];
      server.use(
        http.get(INVITES_URL, () => page(waiting)),
        http.delete(CANCEL_URL, () => {
          waiting = [];
          return HttpResponse.json({ status: "success", data: {} });
        }),
        http.post(INVITES_URL, async ({ request }) => {
          const { email } = (await request.json()) as { email: string };
          waiting = [...waiting, invite(`new-${email}`, email)];
          return HttpResponse.json({ status: "success", data: {} }, { status: 201 });
        }),
      );
      renderWithProviders(
        <>
          <InviteMemberForm />
          <WaitingInvitesCard />
        </>,
      );
      await confirm(user, SAM);
      await screen.findByText(WAS_CANCELLED);

      // Someone else's invite changes nothing about it.
      await sendTo(user, KIM);
      expect(await cancelButton(KIM)).toBeInTheDocument();
      expect(screen.getByText(WAS_CANCELLED)).toBeInTheDocument();

      await user.clear(screen.getByLabelText("Email"));
      await sendTo(user, SAM);
      expect(await cancelButton(SAM)).toBeInTheDocument();
      expect(screen.queryByText(WAS_CANCELLED)).not.toBeInTheDocument();
    });

    it("lists an invite that was sent again in the meantime, and does not call it gone", async () => {
      const user = userEvent.setup();
      let waiting = [samInvite];
      server.use(
        http.get(INVITES_URL, () => page(waiting)),
        http.delete(CANCEL_URL, () => {
          waiting = [invite("invite-sam-2", SAM)];
          return refused(404, NOT_FOUND);
        }),
      );
      renderWithProviders(<WaitingInvitesCard />);
      await confirm(user, SAM);

      expect(await screen.findByText(ALREADY_GONE)).toHaveFocus();
      expect(await cancelButton(SAM)).toBeInTheDocument();
      expect(screen.getByText(ALREADY_GONE)).toBeInTheDocument();
    });

    it("says that it was accepted or cancelled already, and asks for the list again", async () => {
      const user = userEvent.setup();
      const { listed, acceptedElsewhere } = backend([samInvite, kimInvite]);
      server.use(http.delete(CANCEL_URL, () => refused(404, NOT_FOUND)));
      renderWithProviders(<WaitingInvitesCard />);
      const dialog = await openDialog(user, SAM);
      acceptedElsewhere(SAM_ID);
      await user.click(within(dialog).getByRole("button", CANCEL));

      expect(await screen.findByText(ALREADY_GONE)).toHaveFocus();
      expect(screen.queryByText(NOT_FOUND)).not.toBeInTheDocument();
      expect(screen.queryByText(SAM)).not.toBeInTheDocument();
      await waitFor(() => expect(listed).toHaveBeenCalledTimes(2));
      expect(screen.getByText(KIM)).toBeInTheDocument();
    });

    it("keeps the dialog and the invite when it is refused, and says why", async () => {
      const user = userEvent.setup();
      backend([samInvite]);
      server.use(http.delete(CANCEL_URL, () => refused(403, NOT_ALLOWED)));
      renderWithProviders(<WaitingInvitesCard />);
      await confirm(user, SAM);

      const dialog = screen.getByRole("dialog", DIALOG);
      expect(await within(dialog).findByText(NOT_ALLOWED)).toBeInTheDocument();
      expect(screen.getByText(SAM)).toBeInTheDocument();
      expect(await axe(document.body)).toHaveNoViolations();

      // The next dialog does not begin with the last one's refusal.
      await user.click(within(dialog).getByRole("button", KEEP));
      await noDialog();
      expect(within(await openDialog(user, SAM)).queryByText(NOT_ALLOWED)).not.toBeInTheDocument();
    });

    it("sends once and cannot be closed while it is being cancelled", async () => {
      const user = userEvent.setup();
      backend([samInvite]);
      const asked = jest.fn();
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.delete(CANCEL_URL, async () => {
          asked();
          await held;
          return HttpResponse.json({ status: "success", data: {} });
        }),
      );
      renderWithProviders(<WaitingInvitesCard />);
      await confirm(user, SAM);

      const button = await screen.findByRole("button", { name: "Cancelling…" });
      await user.click(button);
      await user.keyboard("{Escape}");
      expect(screen.getByRole("dialog", DIALOG)).toBeInTheDocument();
      expect(asked).toHaveBeenCalledTimes(1);

      release();
      expect(await screen.findByText(WAS_CANCELLED)).toBeInTheDocument();
      expect(asked).toHaveBeenCalledTimes(1);
    });
  });
});
