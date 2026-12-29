import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import MemberList from "@/features/organizations/components/MemberList";
import type { Member } from "@/features/organizations/types";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders, TEST_ORGANIZATION_ID } from "@/src/test-utils/renderWithProviders";

const MEMBERS_URL = `*/organizations/${TEST_ORGANIZATION_ID}/members`;

const member = {
  membershipId: "mem-1",
  userId: "u-1",
  username: "ada",
  email: "ada@example.com",
  role: "owner" as const,
  status: "active" as const,
  joinedAt: "2026-08-01T10:00:00Z",
};

const GRACE_EMAIL = "grace@example.com";
const NOT_FOUND = "Membership not found";
const grace = {
  ...member,
  membershipId: "mem-2",
  userId: "u-2",
  username: "grace",
  email: GRACE_EMAIL,
  role: "member" as const,
};

const membersPage = (members: unknown[], nextCursor: string | null) =>
  HttpResponse.json({ status: "success", message: "Success", data: { members, nextCursor } });

describe("MemberList", () => {
  it("renders members returned for the active organization", async () => {
    server.use(
      http.get(MEMBERS_URL, () =>
        HttpResponse.json({ status: "success", message: "Success", data: { members: [member] } }),
      ),
    );

    renderWithProviders(<MemberList />);

    expect(await screen.findByText("ada")).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
    // The usual status says nothing, so it is left out.
    expect(screen.queryByText(/active/i)).not.toBeInTheDocument();
  });

  it("requests the active organization, not a hardcoded one", async () => {
    // The request URL is the observable proof that the org id reached the API
    // layer. A regression that dropped it would 404 rather than fetch another
    // tenant, but it would still be a scoping failure.
    let requestedUrl = "";
    server.use(
      http.get("*/organizations/:organizationId/members", ({ request }) => {
        requestedUrl = request.url;
        return HttpResponse.json({
          status: "success",
          message: "Success",
          data: { members: [] },
        });
      }),
    );

    renderWithProviders(<MemberList />);

    await waitFor(() => expect(requestedUrl).toContain(TEST_ORGANIZATION_ID));
  });

  it("lists members from every page when the list runs past one page", async () => {
    // The backend answers at most 100 rows a page since lakira-backend #218;
    // the list follows nextCursor until it is null (register row F-76).
    const afters: (string | null)[] = [];
    server.use(
      http.get(MEMBERS_URL, ({ request }) => {
        const after = new URL(request.url).searchParams.get("after");
        afters.push(after);
        return after === "page-2" ? membersPage([grace], null) : membersPage([member], "page-2");
      }),
    );

    const { container } = renderWithProviders(<MemberList />);

    expect(await screen.findByText("grace")).toBeInTheDocument();
    expect(screen.getByText("ada")).toBeInTheDocument();
    expect(afters).toEqual([null, "page-2"]);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("stops following when the backend repeats a cursor", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const afters: (string | null)[] = [];
    server.use(
      http.get(MEMBERS_URL, ({ request }) => {
        const after = new URL(request.url).searchParams.get("after");
        afters.push(after);
        return after === "page-2"
          ? membersPage([grace], "page-2")
          : membersPage([member], "page-2");
      }),
    );

    renderWithProviders(<MemberList />);

    expect(await screen.findByText("grace")).toBeInTheDocument();
    expect(screen.getByText("ada")).toBeInTheDocument();
    expect(afters).toEqual([null, "page-2"]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("shows an empty state when the organization has no members", async () => {
    server.use(
      http.get(MEMBERS_URL, () =>
        HttpResponse.json({ status: "success", message: "Success", data: { members: [] } }),
      ),
    );

    renderWithProviders(<MemberList />);

    expect(await screen.findByText("No members yet.")).toBeInTheDocument();
  });

  it("surfaces a server error instead of rendering an empty table", async () => {
    server.use(
      http.get(MEMBERS_URL, () =>
        HttpResponse.json({ status: "fail", message: "Forbidden" }, { status: 403 }),
      ),
    );

    renderWithProviders(<MemberList />);

    expect(await screen.findByText("Forbidden")).toBeInTheDocument();
    expect(screen.queryByText("No members yet.")).not.toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    server.use(
      http.get(MEMBERS_URL, () =>
        HttpResponse.json({ status: "success", message: "Success", data: { members: [member] } }),
      ),
    );

    const { container } = renderWithProviders(<MemberList />);
    await screen.findByText("ada");

    expect(await axe(container)).toHaveNoViolations();
  });
});

const WRONG_PASSWORD = "Current password is incorrect";
const LAST_OWNER =
  "You are the only owner. To step down or leave, make someone else an owner first.";
const NOT_AN_OWNER =
  "Only an owner can do this, and you are not an owner of the organization that is open now.";
const NOT_A_MEMBER =
  "This page is out of date: they are no longer a member, or another organization is open now.";
const LIST_CHANGED = "The list has changed meanwhile.";
const LOST = "the answer was lost";
const CHANGE_ROLE = "Change role";
const CHANGE_GRACE = "Change role: grace";
const CHANGE_OWN = "Change role: you";
const REMOVE_GRACE = "Remove: grace";
const PASSWORD = "a-long-password";
const PASSWORD_FIELD = "Your current password";

type Reply = { status: number; body: object; headers?: Record<string, string> };
const DONE: Reply = { status: 200, body: { status: "success", message: "OK", data: null } };
const refused = (status: number, message: string): Reply => ({
  status,
  body: { status: "error", message },
});

/** Keeps the members as the backend would, and records what it is asked to change. */
const backend = (initial: Member[]) => {
  const state = {
    members: initial,
    reply: DONE,
    listed: 0,
    /** Made, whatever the answer says. */
    isMadeAnyway: false,
    /** What the list, or a change, waits for before it is answered. */
    listGate: Promise.resolve(),
    changeGate: Promise.resolve(),
  };
  const changes: unknown[] = [];
  const reply = async () => {
    const { status, body, headers } = state.reply;
    await state.changeGate;
    return HttpResponse.json(body, { status, headers });
  };
  const isDone = () => state.reply.status === 200 || state.isMadeAnyway;
  const giveRole = (id: unknown, role: Member["role"]) => {
    state.members = state.members.map((one) => (one.membershipId === id ? { ...one, role } : one));
  };
  server.use(
    http.get(MEMBERS_URL, async () => {
      state.listed += 1;
      await state.listGate;
      return membersPage(state.members, null);
    }),
    http.patch("*/memberships/:id", async ({ params, request }) => {
      const body = (await request.json()) as { role: Member["role"] };
      changes.push(["PATCH", params.id, body]);
      if (isDone()) giveRole(params.id, body.role);
      return reply();
    }),
    http.post("*/memberships/:id/make-owner", async ({ params, request }) => {
      changes.push(["make-owner", params.id, await request.json()]);
      if (isDone()) giveRole(params.id, "owner");
      return reply();
    }),
    http.delete("*/memberships/:id", ({ params }) => {
      changes.push(["DELETE", params.id]);
      if (isDone()) {
        state.members = state.members.filter((one) => one.membershipId !== params.id);
      }
      return reply();
    }),
  );
  return { state, changes };
};

const asOwner = <MemberList ownUserId={member.userId} canManage />;
const rowOf = (name: string) => {
  const row = screen.getByText(name).closest("li");
  if (!row) throw new Error(`${name} has no row`);
  return within(row);
};

const openAs = async (element: React.ReactElement, button: string) => {
  const user = userEvent.setup();
  renderWithProviders(element);
  await user.click(await screen.findByRole("button", { name: button }));
  const dialog = within(await screen.findByRole("dialog"));
  const submit = (name = CHANGE_ROLE) => user.click(dialog.getByRole("button", { name }));
  const choose = (name: string) => user.click(dialog.getByRole("radio", { name }));
  return { user, dialog, submit, choose };
};

/** A promise that waits until it is told to go on. */
const gate = () => {
  let open = () => {};
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open: () => act(async () => open()) };
};

const isClosed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

describe("What an owner can change about the members (#426)", () => {
  const secondOwner: Member = { ...grace, role: "owner" };

  it("offers both changes on another member, and says which row is the user's", async () => {
    backend([member, grace]);
    const { container } = renderWithProviders(asOwner);

    expect(await screen.findByRole("button", { name: CHANGE_GRACE })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: REMOVE_GRACE })).toBeInTheDocument();
    expect(rowOf("ada").getByText("You")).toBeInTheDocument();
    expect(rowOf("grace").queryByText("You")).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("offers nothing to someone who is not an owner", async () => {
    backend([member, grace]);
    renderWithProviders(<MemberList ownUserId={grace.userId} />);

    expect(await screen.findByText("You")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText(LAST_OWNER)).not.toBeInTheDocument();
  });

  it("tells the only owner how to step down, and offers them no button for it", async () => {
    backend([member, grace]);
    renderWithProviders(asOwner);

    expect(await screen.findByText(LAST_OWNER)).toBeInTheDocument();
    expect(rowOf("ada").queryByRole("button")).not.toBeInTheDocument();
  });

  it("lets one of two owners step down, but not remove themselves", async () => {
    backend([member, secondOwner]);
    renderWithProviders(asOwner);

    expect(await screen.findByRole("button", { name: CHANGE_OWN })).toBeInTheDocument();
    expect(rowOf("ada").getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByText(LAST_OWNER)).not.toBeInTheDocument();
  });

  it("shows another status than the usual one, and offers no change there", async () => {
    // Such an owner does not count either: the user is still the only one.
    backend([member, { ...secondOwner, status: "invited" }]);
    renderWithProviders(asOwner);

    expect(await screen.findByText("Owner, invited")).toBeInTheDocument();
    expect(rowOf("grace").queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(LAST_OWNER)).toBeInTheDocument();
  });

  it("waits with the list until the user's role is known", async () => {
    const { state } = backend([member, grace]);
    const { rerender } = renderWithProviders(<MemberList isRoleLoading />);
    await waitFor(() => expect(state.listed).toBe(1));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByText("grace")).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Loading the members" })).toBeInTheDocument();

    rerender(asOwner);
    expect(await screen.findByRole("button", { name: CHANGE_GRACE })).toBeInTheDocument();
  });

  describe("changing a role", () => {
    it("opens on the present role, and sends nothing when it is kept", async () => {
      const { changes } = backend([member, grace]);
      const { dialog, submit } = await openAs(asOwner, CHANGE_GRACE);

      const present = dialog.getByRole("radio", { name: "Member" });
      await waitFor(() => expect(present).toHaveFocus());
      expect(present).toBeChecked();
      expect(await axe(document.body)).toHaveNoViolations();

      await submit();
      expect(await dialog.findByText("Choose another role")).toBeInTheDocument();
      expect(dialog.getByRole("radiogroup", { name: "Role" })).toHaveAccessibleDescription(
        /choose another role/i,
      );
      expect(present).toHaveFocus();
      expect(changes).toEqual([]);
    });

    it("makes a member an admin without a password, says so and moves the focus there", async () => {
      const { changes } = backend([member, grace]);
      const { dialog, submit, choose } = await openAs(asOwner, CHANGE_GRACE);

      await choose("Admin");
      expect(dialog.queryByLabelText(PASSWORD_FIELD)).not.toBeInTheDocument();
      await submit();

      await isClosed();
      expect(await screen.findByText("grace is now an admin.")).toHaveFocus();
      expect(rowOf("grace").getByText("Admin")).toBeInTheDocument();
      expect(changes).toEqual([["PATCH", "mem-2", { role: "admin" }]]);
    });

    it("says what an owner may do, and makes one with the password", async () => {
      const { changes } = backend([member, grace]);
      const { user, dialog, submit, choose } = await openAs(asOwner, CHANGE_GRACE);

      await choose("Owner");
      expect(dialog.getByText(/they can remove you/)).toBeInTheDocument();
      expect(await axe(document.body)).toHaveNoViolations();

      await submit();
      expect(await dialog.findByText("Enter your current password")).toBeInTheDocument();
      expect(changes).toEqual([]);

      await user.type(dialog.getByLabelText(PASSWORD_FIELD), PASSWORD);
      await submit();
      expect(await screen.findByText("grace is now an owner.")).toHaveFocus();
      expect(changes).toEqual([["make-owner", "mem-2", { currentPassword: PASSWORD }]]);
      // Two owners now, so the user can step down.
      expect(await screen.findByRole("button", { name: CHANGE_OWN })).toBeInTheDocument();
    });

    it("shows a wrong password on its field, and keeps the dialog", async () => {
      const { state } = backend([member, grace]);
      state.reply = {
        status: 400,
        body: {
          status: "fail",
          message: "Validation failed",
          errors: [{ field: "currentPassword", message: WRONG_PASSWORD }],
        },
      };
      const { user, dialog, submit, choose } = await openAs(asOwner, CHANGE_GRACE);
      await choose("Owner");
      const password = dialog.getByLabelText(PASSWORD_FIELD);
      await user.type(password, PASSWORD);
      await submit();

      expect(await dialog.findByText(WRONG_PASSWORD)).toBeInTheDocument();
      expect(password).toHaveAccessibleDescription(WRONG_PASSWORD);
      expect(password).toHaveFocus();
      expect(await axe(document.body)).toHaveNoViolations();
    });

    it("says how long to wait after too many wrong passwords", async () => {
      const { state } = backend([member, grace]);
      state.reply = { ...refused(429, "Too many"), headers: { "Retry-After": "540" } };
      const { user, dialog, submit, choose } = await openAs(asOwner, CHANGE_GRACE);
      await choose("Owner");
      await user.type(dialog.getByLabelText(PASSWORD_FIELD), PASSWORD);
      await submit();

      expect(
        await dialog.findByText("Too many attempts. Try again in 9 minutes."),
      ).toBeInTheDocument();
    });

    it("steps the user down", async () => {
      const { changes } = backend([member, secondOwner]);
      const { dialog, submit, choose } = await openAs(asOwner, CHANGE_OWN);

      await choose("Member");
      expect(dialog.getByText(/the invites you sent stop working/)).toBeInTheDocument();
      await submit();

      expect(await screen.findByText("You are now a member.")).toHaveFocus();
      expect(changes).toEqual([["PATCH", "mem-1", { role: "member" }]]);
    });

    it("tells the last owner why they cannot step down, when the page did not know", async () => {
      const { state } = backend([member, secondOwner]);
      const { submit, choose } = await openAs(asOwner, CHANGE_OWN);
      // Meanwhile the other one stepped down.
      state.members = [member, grace];
      state.reply = refused(400, "Cannot demote the last owner of the organization");
      await choose("Admin");
      await submit();

      expect(await screen.findByText(`Your role was not changed. ${LAST_OWNER}`)).toHaveFocus();
      await isClosed();
      await waitFor(() => expect(rowOf("ada").queryByRole("button")).not.toBeInTheDocument());
    });
  });

  describe("removing someone", () => {
    it("asks first, with the focus on the button that changes nothing", async () => {
      const { changes } = backend([member, grace]);
      const { dialog, submit } = await openAs(asOwner, REMOVE_GRACE);

      expect(dialog.getByText(/loses access at once/)).toBeInTheDocument();
      expect(dialog.getByRole("button", { name: "Cancel" })).toHaveFocus();
      expect(await axe(document.body)).toHaveNoViolations();

      await submit("Cancel");
      await isClosed();
      expect(changes).toEqual([]);
    });

    it("takes them off the list, says so and moves the focus there", async () => {
      const { changes } = backend([member, grace]);
      const { submit } = await openAs(asOwner, REMOVE_GRACE);
      await submit("Remove");

      expect(await screen.findByText("grace was removed and no longer has access.")).toHaveFocus();
      expect(screen.queryByText(GRACE_EMAIL)).not.toBeInTheDocument();
      expect(changes).toEqual([["DELETE", "mem-2"]]);
    });
  });

  describe.each([
    {
      change: "a role",
      button: CHANGE_GRACE,
      what: "The role of grace was not changed.",
      send: async ({ choose, submit }: Awaited<ReturnType<typeof openAs>>) => {
        await choose("Admin");
        await submit();
      },
    },
    {
      change: "a removal",
      button: REMOVE_GRACE,
      what: "grace was not removed.",
      send: ({ submit }: Awaited<ReturnType<typeof openAs>>) => submit("Remove"),
    },
  ])("when $change is refused", ({ button, what, send }) => {
    it.each([
      [403, "Forbidden: only owner", NOT_AN_OWNER],
      [404, NOT_FOUND, NOT_A_MEMBER],
    ])("closes on a %i, says why and asks for the list again", async (status, message, reason) => {
      const { state } = backend([member, grace]);
      const opened = await openAs(asOwner, button);
      state.reply = refused(status, message);
      await send(opened);

      expect(await screen.findByText(`${what} ${reason}`)).toHaveFocus();
      await isClosed();
      await waitFor(() => expect(state.listed).toBe(2));
    });

    it("stays open on a fault, and asks for the list again: it may have been made", async () => {
      const { state } = backend([member, grace]);
      const opened = await openAs(asOwner, button);
      state.reply = refused(500, "relation does not exist");
      await send(opened);

      expect(await opened.dialog.findByText(/something went wrong on our side/i)).toBeVisible();
      await waitFor(() => expect(state.listed).toBe(2));
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
  });

  // Without the answer to hold, the list that is asked for again would hide these.
  describe("while the list is asked for again", () => {
    it("already shows the new role", async () => {
      const { state } = backend([member, grace]);
      const { choose, submit } = await openAs(asOwner, CHANGE_GRACE);
      const held = gate();
      state.listGate = held.promise;
      await choose("Admin");
      await submit();

      expect(await screen.findByText("grace is now an admin.")).toBeInTheDocument();
      expect(rowOf("grace").getByText("Admin")).toBeInTheDocument();
      await held.open();
    });

    it("no longer shows who was removed", async () => {
      const { state } = backend([member, grace]);
      const { submit } = await openAs(asOwner, REMOVE_GRACE);
      const held = gate();
      state.listGate = held.promise;
      await submit("Remove");

      expect(await screen.findByText(/^grace was removed/)).toBeInTheDocument();
      expect(screen.queryByText(GRACE_EMAIL)).not.toBeInTheDocument();
      await held.open();
    });
  });

  describe("what the page cannot know", () => {
    it("shows the next member nothing of what was refused for the user", async () => {
      const { state } = backend([member, secondOwner]);
      const { user, submit, choose } = await openAs(asOwner, CHANGE_OWN);
      state.reply = refused(400, "Cannot demote the last owner of the organization");
      await choose("Admin");
      await submit();
      await isClosed();

      await user.click(screen.getByRole("button", { name: CHANGE_GRACE }));
      const next = within(await screen.findByRole("dialog"));
      expect(next.queryByRole("alert")).not.toBeInTheDocument();
      expect(next.queryByText(/last owner/)).not.toBeInTheDocument();
    });

    it("tells the user that another organization is open when their own row is not found", async () => {
      const { state } = backend([member, secondOwner]);
      const { submit, choose } = await openAs(asOwner, CHANGE_OWN);
      state.reply = refused(404, NOT_FOUND);
      await choose("Admin");
      await submit();

      expect(
        await screen.findByText(
          "Your role was not changed. This page is out of date: another organization is open now.",
        ),
      ).toHaveFocus();
    });

    it("keeps a wrong password on its field when the user's own row is out of date", async () => {
      // They were made an owner a moment ago, and the list still says "Admin".
      const { state } = backend([{ ...member, role: "admin" }, secondOwner]);
      const { user, dialog, submit, choose } = await openAs(asOwner, CHANGE_OWN);
      state.reply = {
        status: 400,
        body: {
          status: "fail",
          message: "Validation failed",
          errors: [{ field: "currentPassword", message: WRONG_PASSWORD }],
        },
      };
      await choose("Owner");
      await user.type(dialog.getByLabelText(PASSWORD_FIELD), PASSWORD);
      await submit();

      expect(await dialog.findByText(WRONG_PASSWORD)).toBeInTheDocument();
    });
  });

  describe("when a change is made and its answer is lost", () => {
    it("does not say that the removal was not made, at the next try", async () => {
      const { state } = backend([member, grace]);
      const { dialog, submit } = await openAs(asOwner, REMOVE_GRACE);
      state.reply = refused(502, LOST);
      state.isMadeAnyway = true;
      await submit("Remove");
      expect(await dialog.findByRole("alert")).toBeInTheDocument();

      state.reply = refused(404, NOT_FOUND);
      await submit("Remove");
      expect(await screen.findByText(NOT_A_MEMBER)).toHaveFocus();
    });

    it("does not say that the user's role was not changed, at the next try", async () => {
      const { state } = backend([member, secondOwner]);
      const { dialog, submit, choose } = await openAs(asOwner, CHANGE_OWN);
      state.reply = refused(502, LOST);
      state.isMadeAnyway = true;
      await choose("Admin");
      await submit();
      expect(await dialog.findByRole("alert")).toBeInTheDocument();

      state.reply = refused(403, "Forbidden");
      await submit();
      expect(await screen.findByText(NOT_AN_OWNER)).toHaveFocus();
    });

    it("moves the focus to a sentence when the dialog is closed and its row is gone", async () => {
      const { state } = backend([member, grace]);
      const { dialog, submit } = await openAs(asOwner, REMOVE_GRACE);
      state.reply = refused(502, LOST);
      state.isMadeAnyway = true;
      await submit("Remove");
      expect(await dialog.findByRole("alert")).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByText(GRACE_EMAIL)).not.toBeInTheDocument());

      await submit("Cancel");
      await isClosed();
      expect(await screen.findByText(LIST_CHANGED)).toHaveFocus();
    });
  });

  it("gives the focus back to the button when a dialog is closed and nothing has changed", async () => {
    backend([member, grace]);
    const { submit } = await openAs(asOwner, CHANGE_GRACE);
    await submit("Cancel");

    await isClosed();
    await waitFor(() => expect(screen.getByRole("button", { name: CHANGE_GRACE })).toHaveFocus());
    expect(screen.queryByText(LIST_CHANGED)).not.toBeInTheDocument();
  });

  it.each([
    [CHANGE_GRACE, CHANGE_ROLE],
    [REMOVE_GRACE, "Remove"],
  ])("cannot be closed before the answer is in: %s", async (button, send) => {
    const { state } = backend([member, grace]);
    const { user, choose, submit } = await openAs(asOwner, button);
    const held = gate();
    state.changeGate = held.promise;
    if (send === CHANGE_ROLE) await choose("Admin");
    await submit(send);
    await user.keyboard("{Escape}");

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await held.open();
    await isClosed();
  });
});
