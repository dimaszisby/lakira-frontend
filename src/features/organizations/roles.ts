import type { Member, MemberRole } from "./types";

/** Takes any text, so that a role the backend adds later is shown by its own name. */
export const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

/**
 * May send, see and cancel invites. The backend decides that on every request; the app asks so as
 * not to offer what would be refused (ADR-0090). Without a role nothing is known, so nothing is
 * offered.
 */
export const canManageInvites = (role: MemberRole | undefined): boolean =>
  role === "owner" || role === "admin";

/** The same for changing roles and removing people, which only an owner may do. */
export const canManageMembers = (role: MemberRole | undefined): boolean => role === "owner";

export const isActiveOwner = ({ role, status }: Member): boolean =>
  role === "owner" && status === "active";

/** That owner can neither step down nor leave: an organization always has one. */
export const hasOneOwner = (members: Member[]): boolean =>
  members.filter(isActiveOwner).length === 1;
