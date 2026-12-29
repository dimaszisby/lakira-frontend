import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import OrganizationPageClient from "@/app/(app)/organization/_components/OrganizationPageClient";
import type { MemberRole } from "@/features/organizations/types";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders, TEST_ORGANIZATION_ID } from "@/src/test-utils/renderWithProviders";

// #424, ADR-0090: the page offers what the user's role allows, and asks for nothing else.

const ORGANIZATIONS_URL = "*/api/proxy/organizations";
const MEMBERSHIP_URL = "*/memberships/:id";
const CHANGE_ROLE = "Change role";
const REMOVE_GRACE = "Remove: grace";
const INVITES = { name: "Invites that wait" };
const INVITE_FORM = { name: "Invite a member" };
const TIMESTAMP = "2026-12-20T08:15:00.000Z";

const answer = (data: unknown) => HttpResponse.json({ status: "success", message: "OK", data });

/** The page is opened with "Home". */
const organization = (name: string, role: MemberRole, isCurrent: boolean) => ({
  organizationId: name === "Home" ? TEST_ORGANIZATION_ID : `id-of-${name}`,
  name,
  slug: name.toLowerCase(),
  role,
  joinedAt: TIMESTAMP,
  isCurrent,
});

const ME = { id: "u-1", username: "ada", email: "ada@example.com" };
const row = (id: string, username: string, role: MemberRole) => ({
  membershipId: `of-${id}`,
  userId: id,
  username,
  email: `${username}@example.com`,
  role,
  status: "active",
  joinedAt: TIMESTAMP,
});

/** Counts how often the invites are asked for. */
const backend = (organizations: ReturnType<typeof organization>[]) => {
  const invitesAsked = jest.fn();
  server.use(
    http.get("*/api/proxy/auth/profile", () => answer(ME)),
    http.get(ORGANIZATIONS_URL, () => answer({ organizations, nextCursor: null })),
    http.get(`*/organizations/${TEST_ORGANIZATION_ID}/members`, () =>
      answer({ members: [], nextCursor: null }),
    ),
    http.get(`*/organizations/${TEST_ORGANIZATION_ID}/invites`, () => {
      invitesAsked();
      return answer({ invites: [], nextCursor: null });
    }),
  );
  return invitesAsked;
};

const isDrawn = () => screen.findByText("No members yet.");
/** Long enough for a request that should not be sent to have been sent. */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

describe("The Organization page", () => {
  it.each<MemberRole>(["owner", "admin"])("offers the invites to an %s", async (role) => {
    const invitesAsked = backend([organization("Home", role, true)]);
    const { container } = renderWithProviders(<OrganizationPageClient />);

    expect(await screen.findByRole("heading", INVITES)).toBeInTheDocument();
    expect(screen.getByRole("heading", INVITE_FORM)).toBeInTheDocument();
    expect(await screen.findByText("No invite is waiting.")).toBeInTheDocument();
    expect(invitesAsked).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows a member no invites and no form, and does not ask for the list", async () => {
    // An owner elsewhere: only the role in the open organization counts.
    const invitesAsked = backend([
      organization("Home", "member", true),
      organization("Work", "owner", false),
    ]);
    const { container } = renderWithProviders(<OrganizationPageClient />);

    await isDrawn();
    await screen.findByText("Work");
    await settle();
    expect(screen.queryByRole("heading", INVITES)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", INVITE_FORM)).not.toBeInTheDocument();
    expect(invitesAsked).not.toHaveBeenCalled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("offers nothing once another tab has opened another organization", async () => {
    // The role is one in "Work", and the cards would still ask for "Home".
    // An owner in both, so that nothing but the open organization decides.
    const invitesAsked = backend([
      organization("Home", "owner", false),
      organization("Work", "owner", true),
    ]);
    server.use(
      http.get(`*/organizations/${TEST_ORGANIZATION_ID}/members`, () =>
        answer({
          members: [row(ME.id, ME.username, "owner"), row("u-2", "grace", "owner")],
          nextCursor: null,
        }),
      ),
    );
    renderWithProviders(<OrganizationPageClient />);

    await screen.findByText("grace");
    await screen.findByText("Work");
    await settle();
    expect(screen.queryByRole("heading", INVITE_FORM)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Change role|Remove)/ })).not.toBeInTheDocument();
    expect(invitesAsked).not.toHaveBeenCalled();
  });

  it("offers nothing while the role is not known", async () => {
    const invitesAsked = backend([]);
    server.use(
      http.get(ORGANIZATIONS_URL, () =>
        HttpResponse.json({ status: "error", message: "Not now" }, { status: 400 }),
      ),
    );
    renderWithProviders(<OrganizationPageClient />);

    await isDrawn();
    expect(await screen.findByText("Not now")).toBeInTheDocument();
    await settle();
    expect(screen.queryByRole("heading", INVITE_FORM)).not.toBeInTheDocument();
    expect(invitesAsked).not.toHaveBeenCalled();
    // The way out is on the same page.
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled());
  });

  // #426: the owner's part of the page goes with the role, wherever the change came from.
  describe("the members", () => {
    const CHANGE_GRACE = { name: "Change role: grace" };
    const CHANGE_OWN = { name: "Change role: you" };
    const MEMBERS_URL = `*/organizations/${TEST_ORGANIZATION_ID}/members`;

    /** The user and one more owner, each with a role that a change can take away. */
    const twoOwners = () => {
      const state = { own: "owner" as MemberRole };
      const invitesAsked = backend([]);
      server.use(
        http.get(ORGANIZATIONS_URL, () =>
          answer({ organizations: [organization("Home", state.own, true)], nextCursor: null }),
        ),
        http.get(MEMBERS_URL, () =>
          answer({
            members: [row(ME.id, ME.username, state.own), row("u-2", "grace", "owner")],
            nextCursor: null,
          }),
        ),
        http.patch(MEMBERSHIP_URL, async ({ request }) => {
          state.own = ((await request.json()) as { role: MemberRole }).role;
          return answer(null);
        }),
      );
      return { state, invitesAsked };
    };

    it.each<MemberRole>(["admin", "member"])("offers an %s no change", async (role) => {
      const { state } = twoOwners();
      state.own = role;
      renderWithProviders(<OrganizationPageClient />);

      expect(await screen.findByText("You")).toBeInTheDocument();
      await settle();
      expect(screen.queryByRole("button", CHANGE_GRACE)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", CHANGE_OWN)).not.toBeInTheDocument();
    });

    it("offers no change when the user's own row is not known", async () => {
      twoOwners();
      server.use(
        http.get("*/api/proxy/auth/profile", () =>
          HttpResponse.json({ status: "error", message: "Not now" }, { status: 400 }),
        ),
      );
      renderWithProviders(<OrganizationPageClient />);

      expect(await screen.findByText("grace")).toBeInTheDocument();
      await settle();
      expect(screen.queryByRole("button", CHANGE_GRACE)).not.toBeInTheDocument();
    });

    it("takes the owner's buttons away after stepping down to member, and the invites", async () => {
      const { invitesAsked } = twoOwners();
      const user = userEvent.setup();
      renderWithProviders(<OrganizationPageClient />);

      await user.click(await screen.findByRole("button", CHANGE_OWN));
      const dialog = within(await screen.findByRole("dialog"));
      await user.click(dialog.getByRole("radio", { name: "Member" }));
      await user.click(dialog.getByRole("button", { name: CHANGE_ROLE }));

      expect(await screen.findByText("You are now a member.")).toHaveFocus();
      await settle();
      expect(screen.queryByRole("button", CHANGE_GRACE)).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", INVITES)).not.toBeInTheDocument();
      // Not once more, now that the backend refuses the list.
      expect(invitesAsked).toHaveBeenCalledTimes(1);
    });

    it("takes them away at once, while the user's role is asked for again", async () => {
      const { state } = twoOwners();
      const user = userEvent.setup();
      renderWithProviders(<OrganizationPageClient />);
      await user.click(await screen.findByRole("button", CHANGE_OWN));
      const dialog = within(await screen.findByRole("dialog"));
      await user.click(dialog.getByRole("radio", { name: "Admin" }));

      let goOn = () => {};
      const held = new Promise<void>((resolve) => {
        goOn = resolve;
      });
      server.use(
        http.get(ORGANIZATIONS_URL, async () => {
          await held;
          return answer({
            organizations: [organization("Home", state.own, true)],
            nextCursor: null,
          });
        }),
      );
      await user.click(dialog.getByRole("button", { name: CHANGE_ROLE }));

      expect(await screen.findByText("You are now an admin.")).toBeInTheDocument();
      expect(screen.queryByRole("button", CHANGE_GRACE)).not.toBeInTheDocument();
      expect(screen.getByRole("heading", INVITES)).toBeInTheDocument();
      await act(async () => goOn());
    });

    // The backend ends the invites that someone sent, with their role or their membership.
    it.each([
      ["another member's role was changed", "Change role: grace", CHANGE_ROLE, 200],
      ["someone was removed", REMOVE_GRACE, "Remove", 200],
      ["a removal got no answer, since it may have been made", REMOVE_GRACE, "Remove", 502],
    ])("asks for the invites again when %s", async (_case, button, send, status) => {
      const { invitesAsked } = twoOwners();
      const reply = () =>
        HttpResponse.json({ status: "success", message: "OK", data: null }, { status });
      server.use(http.patch(MEMBERSHIP_URL, reply), http.delete(MEMBERSHIP_URL, reply));
      const user = userEvent.setup();
      renderWithProviders(<OrganizationPageClient />);
      await user.click(await screen.findByRole("button", { name: button }));
      await waitFor(() => expect(invitesAsked).toHaveBeenCalledTimes(1));
      const dialog = within(await screen.findByRole("dialog"));
      if (send === CHANGE_ROLE) await user.click(dialog.getByRole("radio", { name: "Member" }));
      await user.click(dialog.getByRole("button", { name: send }));

      await waitFor(() => expect(invitesAsked).toHaveBeenCalledTimes(2));
    });

    it("keeps what a 403 said when the owner's buttons go away with it", async () => {
      const { state } = twoOwners();
      server.use(
        http.delete(MEMBERSHIP_URL, () => {
          // Another owner was faster.
          state.own = "admin";
          return HttpResponse.json({ status: "fail", message: "Forbidden" }, { status: 403 });
        }),
      );
      const user = userEvent.setup();
      renderWithProviders(<OrganizationPageClient />);

      await user.click(await screen.findByRole("button", { name: REMOVE_GRACE }));
      const dialog = within(await screen.findByRole("dialog"));
      await user.click(dialog.getByRole("button", { name: "Remove" }));

      const told = await screen.findByText(/^grace was not removed. Only an owner can do this/);
      await waitFor(() =>
        expect(screen.queryByRole("button", CHANGE_GRACE)).not.toBeInTheDocument(),
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(told).toHaveFocus();
    });
  });
});
