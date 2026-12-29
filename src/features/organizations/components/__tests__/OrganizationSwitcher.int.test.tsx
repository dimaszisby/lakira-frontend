import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import OrganizationSwitcher from "@/features/organizations/components/OrganizationSwitcher";
import { hardNavigate } from "@/lib/hard-navigate";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

jest.mock("@/lib/hard-navigate", () => ({ hardNavigate: jest.fn() }));

const mockHardNavigate = jest.mocked(hardNavigate);

const ORGANIZATIONS_URL = "*/organizations";
const SWITCH_URL = "*/auth/switch-org";
const LEAVE_URL = "*/auth/leave-org";

/** The switch button for the non-current organization in most tests. */
const SWITCH_TO_BETA = { name: "Switch to Beta" };

const acme = {
  organizationId: "org-acme",
  name: "Acme",
  slug: "acme",
  role: "owner" as const,
  joinedAt: "2026-01-10T09:00:00Z",
  isCurrent: true,
};

const beta = {
  organizationId: "org-beta",
  name: "Beta",
  slug: "beta",
  role: "member" as const,
  joinedAt: "2026-05-01T09:00:00Z",
  isCurrent: false,
};

const listResponse = (organizations: unknown[]) =>
  HttpResponse.json({ status: "success", message: "Success", data: { organizations } });

// A status the API client does not retry. `axios-retry` retries GETs on 5xx
// with exponential backoff (src/services/api/api.ts), which would hold the
// component in its loading state for seconds; the error state itself does not
// depend on which status arrived.
const listFailure = () =>
  HttpResponse.json({ status: "fail", message: "Forbidden" }, { status: 403 });

/** How a pressed button is switched off: `disabled` would take the focus off it (ADR-0078). */
const WORKING = ["aria-disabled", "true"] as const;

/** The proxy takes the token out, so nothing is left in the body. */
const switched = () => HttpResponse.json({ status: "success", data: {} });

const listOrganizations = (organizations: unknown[]) =>
  server.use(http.get(ORGANIZATIONS_URL, () => listResponse(organizations)));

describe("OrganizationSwitcher", () => {
  beforeEach(() => {
    mockHardNavigate.mockReset();
  });

  describe("listing", () => {
    it("lists every organization with the user's role in it (AC-1)", async () => {
      listOrganizations([acme, beta]);

      renderWithProviders(<OrganizationSwitcher />);

      const list = await screen.findByRole("list");
      const items = within(list).getAllByRole("listitem");
      expect(items).toHaveLength(2);
      expect(within(items[0]).getByText("Acme")).toBeInTheDocument();
      expect(within(items[0]).getByText(/Owner/)).toBeInTheDocument();
      expect(within(items[1]).getByText("Beta")).toBeInTheDocument();
      expect(within(items[1]).getByText(/Member/)).toBeInTheDocument();
    });

    it("lists organizations from every page when the list runs past one page", async () => {
      // At most 100 rows a page since lakira-backend #218 (register row F-76).
      const afters: (string | null)[] = [];
      server.use(
        http.get(ORGANIZATIONS_URL, ({ request }) => {
          const after = new URL(request.url).searchParams.get("after");
          afters.push(after);
          const [organizations, nextCursor] =
            after === "page-2" ? [[beta], null] : [[acme], "page-2"];
          return HttpResponse.json({
            status: "success",
            message: "Success",
            data: { organizations, nextCursor },
          });
        }),
      );

      const { container } = renderWithProviders(<OrganizationSwitcher />);

      const list = await screen.findByRole("list");
      await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(2));
      expect(within(list).getByText("Acme")).toBeInTheDocument();
      expect(within(list).getByText("Beta")).toBeInTheDocument();
      expect(afters).toEqual([null, "page-2"]);
      expect(await axe(container)).toHaveNoViolations();
    });

    it("marks the current organization in text and offers it no switch (AC-2)", async () => {
      listOrganizations([acme, beta]);

      renderWithProviders(<OrganizationSwitcher />);

      const [acmeItem, betaItem] = within(await screen.findByRole("list")).getAllByRole("listitem");
      expect(within(acmeItem).getByText(/Current/)).toBeInTheDocument();
      expect(within(acmeItem).queryByRole("button")).not.toBeInTheDocument();
      expect(within(betaItem).queryByText(/Current/)).not.toBeInTheDocument();
    });

    it("names each switch button after its organization (AC-3)", async () => {
      listOrganizations([acme, beta]);

      renderWithProviders(<OrganizationSwitcher />);

      expect(await screen.findByRole("button", SWITCH_TO_BETA)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Switch to Acme/ })).not.toBeInTheDocument();
    });

    it("shows a single organization as current, with no buttons (AC-9)", async () => {
      listOrganizations([acme]);

      renderWithProviders(<OrganizationSwitcher />);

      expect(await screen.findByText("You belong to one organization.")).toBeInTheDocument();
      expect(screen.getByText(/Current/)).toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("shows a loading state until the list arrives (AC-9)", async () => {
      listOrganizations([acme, beta]);

      renderWithProviders(<OrganizationSwitcher />);

      expect(screen.getByRole("status", { name: "Loading your organizations" })).toBeVisible();
      // Not "Switch to another organization you belong to.": it takes two lines on a narrow phone, and
      // the cards below moved when one organization arrived (`list-loading-height.cy.ts`, #394).
      expect(screen.getByText("The organizations you belong to.")).toBeInTheDocument();
      await screen.findByRole("list");
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("shows an error with a retry that recovers (AC-9)", async () => {
      let calls = 0;
      server.use(
        http.get(ORGANIZATIONS_URL, () => {
          calls += 1;
          return calls === 1 ? listFailure() : listResponse([acme, beta]);
        }),
      );
      const user = userEvent.setup();

      renderWithProviders(<OrganizationSwitcher />);

      await user.click(await screen.findByRole("button", { name: "Try again" }));

      expect(await screen.findByRole("button", SWITCH_TO_BETA)).toBeInTheDocument();
      expect(calls).toBe(2);
    });
  });

  describe("switching", () => {
    // The proxy stores the new session on the switch response and strips the
    // token (ADR-0025), so the client makes one request and the body is empty.
    // The MSW server errors on any undeclared request, which is what shows no
    // second, session-storing call is made.
    it("switches, then reloads into /dashboard (AC-4)", async () => {
      listOrganizations([acme, beta]);
      let switchBody: unknown;
      server.use(
        http.post(SWITCH_URL, async ({ request }) => {
          switchBody = await request.json();
          return switched();
        }),
      );
      const user = userEvent.setup();

      renderWithProviders(<OrganizationSwitcher />);
      await user.click(await screen.findByRole("button", SWITCH_TO_BETA));

      await waitFor(() => expect(mockHardNavigate).toHaveBeenCalledWith("/dashboard"));
      expect(switchBody).toEqual({ organizationId: "org-beta" });
      expect(mockHardNavigate).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["a 403", () => HttpResponse.json({ status: "fail", message: "Forbidden" }, { status: 403 })],
      ["a network failure", () => HttpResponse.error()],
      [
        "a 502 because the proxy could not start the new session",
        () => HttpResponse.json({ error: "The session could not be started." }, { status: 502 }),
      ],
    ])("stays put and announces an error on %s (AC-7)", async (_label, respond) => {
      listOrganizations([acme, beta]);
      server.use(http.post(SWITCH_URL, respond));
      const user = userEvent.setup();

      renderWithProviders(<OrganizationSwitcher />);
      await user.click(await screen.findByRole("button", SWITCH_TO_BETA));

      expect(await screen.findByRole("alert")).toBeInTheDocument();
      expect(mockHardNavigate).not.toHaveBeenCalled();
      expect(screen.getByRole("button", SWITCH_TO_BETA)).toBeEnabled();
    });

    it("sends one switch, and switches off the other buttons meanwhile (AC-8)", async () => {
      const gamma = { ...beta, organizationId: "org-gamma", name: "Gamma", slug: "gamma" };
      listOrganizations([acme, beta, gamma]);
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const sent = jest.fn();
      server.use(
        http.post(SWITCH_URL, async () => {
          sent();
          await held;
          return switched();
        }),
      );
      const user = userEvent.setup();

      renderWithProviders(<OrganizationSwitcher />);
      await user.click(await screen.findByRole("button", SWITCH_TO_BETA));

      // Not `disabled`: it has the focus, which a browser would take away (ADR-0078).
      const pressed = screen.getByRole("button", SWITCH_TO_BETA);
      await waitFor(() => expect(pressed).toHaveAttribute(...WORKING));
      expect(pressed).toBeEnabled();
      expect(screen.getByRole("button", { name: "Switch to Gamma" })).toBeDisabled();
      await user.click(pressed);

      release();

      // Still disabled after the switch settles: the page is about to unload.
      await waitFor(() => expect(mockHardNavigate).toHaveBeenCalled());
      expect(screen.getByRole("button", { name: "Switch to Gamma" })).toBeDisabled();
      expect(pressed).toHaveAttribute(...WORKING);
      expect(sent).toHaveBeenCalledTimes(1);
    });
  });

  // #428. Who may leave is the page's to say: `OrganizationPageClient.int.test.tsx`.
  describe("leaving", () => {
    const LEAVE_ACME = { name: "Leave Acme" };
    const ONLY_OWNER =
      "You are the only owner. To step down or leave, make someone else an owner first.";
    const TAIL = "To come back, you need a new invite.";
    const refuse = (status: number, message: string) => () =>
      HttpResponse.json({ status: "fail", message }, { status });

    /** Answers a leave with `respond`, and gives back what was sent. */
    const answerLeave = (respond: () => Response | Promise<Response>) => {
      const sent: unknown[] = [];
      server.use(
        http.post(LEAVE_URL, async ({ request }) => {
          sent.push(await request.json());
          return respond();
        }),
      );
      return sent;
    };

    const openDialog = async (organizations: unknown[] = [acme, beta]) => {
      listOrganizations(organizations);
      const user = userEvent.setup();
      const view = renderWithProviders(<OrganizationSwitcher canLeave />);
      await user.click(await screen.findByRole("button", LEAVE_ACME));
      const dialog = await screen.findByRole("dialog", { name: "Leave this organization?" });
      const button = (name: string) => within(dialog).getByRole("button", { name });
      return { user, dialog, button, ...view };
    };

    it("is offered for the open organization only, and only to someone who can", async () => {
      listOrganizations([acme, beta]);
      const { rerender } = renderWithProviders(<OrganizationSwitcher canLeave />);

      const [acmeItem, betaItem] = within(await screen.findByRole("list")).getAllByRole("listitem");
      expect(within(acmeItem).getByRole("button", LEAVE_ACME)).toBeInTheDocument();
      expect(within(betaItem).queryByRole("button", { name: /Leave/ })).not.toBeInTheDocument();

      rerender(<OrganizationSwitcher />);
      expect(screen.queryByRole("button", { name: /Leave/ })).not.toBeInTheDocument();
      expect(screen.getByRole("button", SWITCH_TO_BETA)).toBeInTheDocument();
    });

    const gamma = { ...beta, organizationId: "org-gamma", name: "Gamma", slug: "gamma" };
    const asMember = { ...acme, role: "member" };
    const STAYS = "You lose access to Acme at once. What you recorded stays there";

    it.each([
      [
        "an owner with others",
        // The oldest one is not the first that is left out of the list.
        [beta, acme, gamma],
        `${STAYS}, and the invites you sent stop working. ${TAIL} Afterwards you are in Beta.`,
      ],
      [
        "a member with another",
        [asMember, gamma],
        `${STAYS}. ${TAIL} Afterwards you are in Gamma.`,
      ],
      [
        "a member with no other",
        [asMember],
        `${STAYS}. ${TAIL} This is your only organization, so you get a new, empty one.`,
      ],
    ])("says what it means for %s, and sends nothing yet", async (_who, organizations, says) => {
      const sent = answerLeave(() => switched());
      const { user, dialog, button } = await openDialog(organizations);

      expect(dialog).toHaveAccessibleDescription(says);
      expect(button("Cancel")).toHaveFocus();
      expect(await axe(document.body)).toHaveNoViolations();

      await user.click(button("Cancel"));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.getByRole("button", LEAVE_ACME)).toHaveFocus();
      expect(sent).toEqual([]);
    });

    it("leaves, then reloads into /dashboard, and stays shut to a second press", async () => {
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const sent = answerLeave(async () => {
        await held;
        return switched();
      });
      const { user, button } = await openDialog();
      await user.click(button("Leave"));

      const pressed = button("Leaving…");
      expect(pressed).toHaveAttribute(...WORKING);
      expect(pressed).toBeEnabled();
      await user.keyboard("{Escape}");
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(mockHardNavigate).not.toHaveBeenCalled();
      release();

      await waitFor(() => expect(mockHardNavigate).toHaveBeenCalledWith("/dashboard"));
      // The page is about to unload, so nothing comes back to life.
      await user.click(pressed);
      await user.keyboard("{Escape}");
      expect(button("Leaving…")).toHaveAttribute(...WORKING);
      expect(mockHardNavigate).toHaveBeenCalledTimes(1);
      expect(sent).toEqual([{ organizationId: "org-acme" }]);
    });

    it("loads the page again when another tab has opened another organization", async () => {
      answerLeave(refuse(403, "Forbidden: not the organization this session is in"));
      const { user, button } = await openDialog();
      await user.click(button("Leave"));

      await waitFor(() => expect(mockHardNavigate).toHaveBeenCalledWith("/organization?notLeft=1"));
      expect(mockHardNavigate).toHaveBeenCalledTimes(1);
      expect(button("Leaving…")).toHaveAttribute(...WORKING);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("tells someone who is the only owner by now what to do first", async () => {
      answerLeave(refuse(400, "The last owner cannot leave the organization"));
      const { user, button, container } = await openDialog();
      let asked = 0;
      server.use(
        http.get(ORGANIZATIONS_URL, () => {
          asked += 1;
          return listResponse([acme, beta]);
        }),
      );
      await user.click(button("Leave"));

      expect(await screen.findByText(ONLY_OWNER)).toHaveFocus();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await waitFor(() => expect(asked).toBe(1));
      expect(await axe(container)).toHaveNoViolations();

      // It is about the last try only.
      await user.click(screen.getByRole("button", LEAVE_ACME));
      expect(screen.queryByText(ONLY_OWNER)).not.toBeInTheDocument();
    });

    it.each([
      [
        "an owner has just removed them",
        401,
        { error: "ended", code: "MEMBERSHIP_ENDED" },
        /^You are no longer a member/,
        0,
      ],
      ["they tried too often", 429, { message: "Slow down" }, /^Slow down$/, 0],
      ["the server has a fault", 502, {}, /^Something went wrong on our side/, 1],
    ])("says in the dialog that %s", async (_why, status, body, says, askedAgain) => {
      answerLeave(() => HttpResponse.json(body, { status }));
      const { user, dialog, button } = await openDialog();
      let asked = 0;
      server.use(
        http.get(ORGANIZATIONS_URL, () => {
          asked += 1;
          return listResponse([acme, beta]);
        }),
      );
      await user.click(button("Leave"));

      expect(await within(dialog).findByText(says)).toBeInTheDocument();
      expect(button("Leave")).toBeEnabled();
      expect(mockHardNavigate).not.toHaveBeenCalled();
      expect(await axe(document.body)).toHaveNoViolations();
      // Without an answer they may have left, so the lists are asked for again.
      await waitFor(() => expect(asked).toBe(askedAgain));

      // Not in the dialog the next time.
      await user.click(button("Cancel"));
      await user.click(await screen.findByRole("button", LEAVE_ACME));
      expect(within(await screen.findByRole("dialog")).queryByText(says)).not.toBeInTheDocument();
    });

    it("puts the focus on a sentence when the button has gone behind the dialog", async () => {
      const { user, button, rerender } = await openDialog();
      rerender(<OrganizationSwitcher />);
      await user.click(button("Cancel"));

      expect(await screen.findByText("The list has changed meanwhile.")).toHaveFocus();
    });

    const NOT_THAT_ONE = "Not that one";

    it("takes the message of a refused switch away", async () => {
      listOrganizations([acme, beta]);
      server.use(http.post(SWITCH_URL, refuse(403, NOT_THAT_ONE)));
      const user = userEvent.setup();
      renderWithProviders(<OrganizationSwitcher canLeave />);
      await user.click(await screen.findByRole("button", SWITCH_TO_BETA));
      expect(await screen.findByText(NOT_THAT_ONE)).toBeInTheDocument();

      await user.click(screen.getByRole("button", LEAVE_ACME));
      expect(screen.queryByText(NOT_THAT_ONE)).not.toBeInTheDocument();
    });

    it("takes its own message away when a switch starts", async () => {
      answerLeave(refuse(400, "The last owner cannot leave the organization"));
      const { user, button } = await openDialog();
      await user.click(button("Leave"));
      expect(await screen.findByText(ONLY_OWNER)).toBeInTheDocument();
      server.use(http.post(SWITCH_URL, refuse(403, NOT_THAT_ONE)));
      await user.click(screen.getByRole("button", SWITCH_TO_BETA));

      expect(await screen.findByText(NOT_THAT_ONE)).toBeInTheDocument();
      expect(screen.queryByText(ONLY_OWNER)).not.toBeInTheDocument();
    });

    it("cannot be pressed while a switch is on its way", async () => {
      listOrganizations([acme, beta]);
      server.use(http.post(SWITCH_URL, () => switched()));
      const user = userEvent.setup();
      renderWithProviders(<OrganizationSwitcher canLeave />);
      await user.click(await screen.findByRole("button", SWITCH_TO_BETA));

      await waitFor(() => expect(mockHardNavigate).toHaveBeenCalled());
      expect(screen.getByRole("button", LEAVE_ACME)).toBeDisabled();
    });
  });

  describe("accessibility (AC-10)", () => {
    it("has no violations with several organizations", async () => {
      listOrganizations([acme, beta]);

      const { container } = renderWithProviders(<OrganizationSwitcher />);
      await screen.findByRole("button", SWITCH_TO_BETA);

      expect(await axe(container)).toHaveNoViolations();
    });

    it("has no violations with one organization", async () => {
      listOrganizations([acme]);

      const { container } = renderWithProviders(<OrganizationSwitcher />);
      await screen.findByText("You belong to one organization.");

      expect(await axe(container)).toHaveNoViolations();
    });

    it("has no violations while loading", async () => {
      listOrganizations([acme, beta]);

      const { container } = renderWithProviders(<OrganizationSwitcher />);

      expect(await axe(container)).toHaveNoViolations();
      await screen.findByRole("list");
    });

    it("has no violations in the error state", async () => {
      server.use(http.get(ORGANIZATIONS_URL, () => listFailure()));

      const { container } = renderWithProviders(<OrganizationSwitcher />);
      await screen.findByRole("button", { name: "Try again" });

      expect(await axe(container)).toHaveNoViolations();
    });

    it("has no violations after a failed switch", async () => {
      listOrganizations([acme, beta]);
      server.use(
        http.post(SWITCH_URL, () =>
          HttpResponse.json({ status: "fail", message: "Forbidden" }, { status: 403 }),
        ),
      );
      const user = userEvent.setup();

      const { container } = renderWithProviders(<OrganizationSwitcher />);
      await user.click(await screen.findByRole("button", SWITCH_TO_BETA));
      await screen.findByRole("alert");

      expect(await axe(container)).toHaveNoViolations();
    });
  });
});
