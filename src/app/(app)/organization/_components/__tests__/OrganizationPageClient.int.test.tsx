import { act, screen, waitFor } from "@testing-library/react";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import OrganizationPageClient from "@/app/(app)/organization/_components/OrganizationPageClient";
import type { MemberRole } from "@/features/organizations/types";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders, TEST_ORGANIZATION_ID } from "@/src/test-utils/renderWithProviders";

// #424, ADR-0090: the page offers what the user's role allows, and asks for nothing else.

const ORGANIZATIONS_URL = "*/api/proxy/organizations";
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

/** Counts how often the invites are asked for. */
const backend = (organizations: ReturnType<typeof organization>[]) => {
  const invitesAsked = jest.fn();
  server.use(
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
    const invitesAsked = backend([
      organization("Home", "member", false),
      organization("Work", "owner", true),
    ]);
    renderWithProviders(<OrganizationPageClient />);

    await isDrawn();
    await screen.findByText("Work");
    await settle();
    expect(screen.queryByRole("heading", INVITE_FORM)).not.toBeInTheDocument();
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
});
