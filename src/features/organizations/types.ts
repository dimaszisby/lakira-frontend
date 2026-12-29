import type { components } from "@/types/api/generated/lakira-backend";

/**
 * Membership shapes, mirroring the `Member` schema in
 * `docs/reference/api/lakira-backend-openapi.json`. Verified against a live
 * response on 2026-08-29.
 */

/** Roles a membership can hold. `owner` is assigned by the backend, never invited. */
export type MemberRole = "owner" | "admin" | "member";

/** What someone can be invited as, or changed to without a password. `makeOwner` adds an owner. */
export type InvitableRole = Extract<MemberRole, "admin" | "member">;

export type MemberStatus = "active" | "invited" | "removed";

export type Member = {
  membershipId: string;
  userId: string;
  username: string;
  email: string;
  role: MemberRole;
  status: MemberStatus;
  joinedAt: string;
};

export type MembersResponse = {
  members: Member[];
};

/**
 * One page of `GET /organizations/{id}/members`, 100 rows at most. `listMembers`
 * follows `nextCursor` and returns every page as one `MembersResponse`.
 */
export type MembersPage = MembersResponse & { nextCursor?: string | null };

/**
 * An invite that can still be accepted, from `GET /organizations/{id}/invites`. The list leaves out
 * one that was accepted, has expired, or whose sender could no longer send it.
 */
export type WaitingInvite = components["schemas"]["WaitingInvite"];

/** One page of the waiting invites; it can be short, or empty, and still have a next one. */
export type WaitingInvitesPage = { invites: WaitingInvite[]; nextCursor: string | null };

/**
 * One of the organizations the signed-in user belongs to, from
 * `GET /organizations`.
 *
 * Aliased from the generated schema rather than written by hand, so a backend
 * change to the shape surfaces as a type error at the next sync. See D-05 in
 * `docs/internal/initiatives/org-switcher/decisions.md`.
 */
export type UserOrganization = components["schemas"]["UserOrganization"];

export type UserOrganizationsResponse = {
  organizations: UserOrganization[];
};

/** One page of `GET /organizations`; `listMyOrganizations` follows it to the last. */
export type UserOrganizationsPage = UserOrganizationsResponse & { nextCursor?: string | null };
