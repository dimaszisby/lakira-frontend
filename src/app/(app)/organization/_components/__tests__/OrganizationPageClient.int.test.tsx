import { QueryClient } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import OrganizationPageClient from "@/app/(app)/organization/_components/OrganizationPageClient";
import type { MemberRole } from "@/features/organizations/types";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders, TEST_ORGANIZATION_ID } from "@/src/test-utils/renderWithProviders";

jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

// #424, ADR-0090: the page offers what the user's role allows, and asks for nothing else.

const ORGANIZATIONS_URL = "*/api/proxy/organizations";
const MEMBERS_URL = `*/organizations/${TEST_ORGANIZATION_ID}/members`;
const MEMBERSHIP_URL = "*/memberships/:id";
const CHANGE_ROLE = "Change role";
const CHANGE_GRACE_NAME = "Change role: grace";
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
    http.get(MEMBERS_URL, () => answer({ members: [], nextCursor: null })),
    http.get(`*/organizations/${TEST_ORGANIZATION_ID}/invites`, () => {
      invitesAsked();
      return answer({ invites: [], nextCursor: null });
    }),
  );
  return invitesAsked;
};

const renderPage = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { queryClient, ...renderWithProviders(<OrganizationPageClient />, { queryClient }) };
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
      http.get(MEMBERS_URL, () =>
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
    const CHANGE_GRACE = { name: CHANGE_GRACE_NAME };
    const CHANGE_OWN = { name: "Change role: you" };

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
      ["another member's role was changed", CHANGE_GRACE_NAME, CHANGE_ROLE, 200],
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

  // #428
  describe("leaving", () => {
    const LEAVE = { name: "Leave Home" };
    const ONLY_OWNER =
      "You are the only owner. To step down or leave, make someone else an owner first.";
    const ME_AS = (role: MemberRole) => row(ME.id, ME.username, role);
    const GRACE_AS = (role: MemberRole) => row("u-2", "grace", role);

    const withMembers = (members: ReturnType<typeof row>[]) =>
      server.use(http.get(MEMBERS_URL, () => answer({ members, nextCursor: null })));

    it.each<[MemberRole, MemberRole]>([
      ["owner", "owner"],
      ["admin", "owner"],
      ["member", "owner"],
    ])("is offered to someone with the role %s when there is another owner", async (own, other) => {
      backend([organization("Home", own, true)]);
      withMembers([ME_AS(own), GRACE_AS(other)]);
      const { container } = renderWithProviders(<OrganizationPageClient />);

      expect(await screen.findByRole("button", LEAVE)).toBeInTheDocument();
      await screen.findByText("grace");
      expect(await axe(container)).toHaveNoViolations();
    });

    it("tells the only owner what to do first, and never offers them the button", async () => {
      backend([organization("Home", "owner", true)]);
      let goOn = () => {};
      const held = new Promise<void>((resolve) => {
        goOn = resolve;
      });
      server.use(
        http.get(MEMBERS_URL, async () => {
          await held;
          return answer({ members: [ME_AS("owner"), GRACE_AS("admin")], nextCursor: null });
        }),
      );
      renderWithProviders(<OrganizationPageClient />);

      // Nobody knows yet whether there is another owner.
      expect(await screen.findByText("Home")).toBeInTheDocument();
      await settle();
      expect(screen.queryByRole("button", LEAVE)).not.toBeInTheDocument();
      await act(async () => goOn());

      expect(await screen.findByText(ONLY_OWNER)).toBeInTheDocument();
      expect(screen.queryByRole("button", LEAVE)).not.toBeInTheDocument();
    });

    it("is offered to an owner when the members cannot be loaded", async () => {
      backend([organization("Home", "owner", true)]);
      server.use(
        http.get(MEMBERS_URL, () =>
          HttpResponse.json({ status: "error", message: "Not now" }, { status: 400 }),
        ),
      );
      renderWithProviders(<OrganizationPageClient />);

      expect(await screen.findByRole("button", LEAVE)).toBeInTheDocument();
    });

    it("is not offered for an organization that another tab has opened", async () => {
      backend([organization("Home", "member", false), organization("Work", "member", true)]);
      renderWithProviders(<OrganizationPageClient />);

      await screen.findByText("Work");
      await isDrawn();
      await settle();
      expect(screen.queryByRole("button", { name: /^Leave/ })).not.toBeInTheDocument();
    });

    /** The user and Grace, who is an owner until `state` says otherwise. */
    const withGrace = () => {
      const state = { grace: "owner" as MemberRole };
      backend([organization("Home", "owner", true)]);
      server.use(
        http.get(MEMBERS_URL, () =>
          answer({ members: [ME_AS("owner"), GRACE_AS(state.grace)], nextCursor: null }),
        ),
      );
      return state;
    };
    const switcher = () =>
      within(
        screen.getByRole("heading", { name: "Your organizations" }).closest(".card") as HTMLElement,
      );

    it("says why it was refused only until there is another owner again", async () => {
      const state = withGrace();
      server.use(
        http.post("*/auth/leave-org", () => {
          state.grace = "member";
          return HttpResponse.json({ status: "fail", message: "Last owner" }, { status: 400 });
        }),
        http.post("*/memberships/:id/make-owner", () => {
          state.grace = "owner";
          return answer(null);
        }),
      );
      const user = userEvent.setup();
      renderWithProviders(<OrganizationPageClient />);
      await user.click(await screen.findByRole("button", LEAVE));
      await user.click(
        within(await screen.findByRole("dialog")).getByRole("button", { name: "Leave" }),
      );

      expect(await switcher().findByText(ONLY_OWNER)).toHaveFocus();
      await waitFor(() => expect(screen.queryByRole("button", LEAVE)).not.toBeInTheDocument());
      expect(switcher().getByText(ONLY_OWNER)).toBeInTheDocument();

      await user.click(await screen.findByRole("button", { name: CHANGE_GRACE_NAME }));
      const dialog = within(await screen.findByRole("dialog"));
      await user.click(dialog.getByRole("radio", { name: "Owner" }));
      await user.type(dialog.getByLabelText(/current password/i), "the-password");
      await user.click(dialog.getByRole("button", { name: CHANGE_ROLE }));

      expect(await screen.findByRole("button", LEAVE)).toBeInTheDocument();
      expect(screen.queryByText(ONLY_OWNER)).not.toBeInTheDocument();
    });

    it("says why the button has gone when they close the dialog", async () => {
      const state = withGrace();
      const user = userEvent.setup();
      const { queryClient } = renderPage();
      await user.click(await screen.findByRole("button", LEAVE));
      const dialog = within(await screen.findByRole("dialog"));
      state.grace = "member";
      await act(async () => queryClient.invalidateQueries());
      await user.click(dialog.getByRole("button", { name: "Cancel" }));

      expect(await switcher().findByText(ONLY_OWNER)).toHaveFocus();
    });

    it("comes and goes with the other owners", async () => {
      backend([organization("Home", "owner", true)]);
      const state = { grace: "owner" as MemberRole };
      server.use(
        http.get(MEMBERS_URL, () =>
          answer({ members: [ME_AS("owner"), GRACE_AS(state.grace)], nextCursor: null }),
        ),
        http.patch(MEMBERSHIP_URL, () => {
          state.grace = "member";
          return answer(null);
        }),
      );
      const user = userEvent.setup();
      renderWithProviders(<OrganizationPageClient />);
      expect(await screen.findByRole("button", LEAVE)).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: CHANGE_GRACE_NAME }));
      const dialog = within(await screen.findByRole("dialog"));
      await user.click(dialog.getByRole("radio", { name: "Member" }));
      await user.click(dialog.getByRole("button", { name: CHANGE_ROLE }));

      await screen.findByText("grace is now a member.");
      expect(screen.queryByRole("button", LEAVE)).not.toBeInTheDocument();
    });

    it("says once that it did not happen, when another organization was open", async () => {
      window.history.replaceState({}, "", "/organization?notLeft=1&x=1");
      backend([organization("Home", "member", true)]);
      const { container } = renderWithProviders(<OrganizationPageClient />);

      expect(screen.getByRole("alert")).toHaveTextContent(/^Nothing was changed just now\./);
      // It is there from the start, so nothing else reads it out.
      expect(screen.getByRole("alert").parentElement).toHaveFocus();
      // So that a reload does not say it again.
      expect(window.location.search).toBe("?x=1");
      await screen.findByRole("button", LEAVE);
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
      window.history.replaceState({}, "", "/");
    });
  });
});
