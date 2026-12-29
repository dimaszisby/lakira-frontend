import type { QueryClient } from "@tanstack/react-query";

import { organizationKeys } from "./keys";
import { canManageInvites } from "./roles";
import type {
  Member,
  MemberRole,
  MembersResponse,
  UserOrganizationsResponse,
  WaitingInvite,
} from "./types";

/** Refetch the invites that wait after one was sent, or went with its sender's role. */
export const invalidateInvites = async (qc: QueryClient, organizationId: string) => {
  await qc.invalidateQueries({ queryKey: organizationKeys.invites(organizationId) });
};

/**
 * Takes an invite that no longer waits off the list. The list is then asked for again, without
 * waiting: a slow answer must not hold the dialog open.
 */
export const dropInvite = (qc: QueryClient, organizationId: string, inviteId: string) => {
  qc.setQueryData<WaitingInvite[]>(organizationKeys.invites(organizationId), (invites) =>
    invites?.filter((invite) => invite.inviteId !== inviteId),
  );
  void invalidateInvites(qc, organizationId);
};

/**
 * Asks again for everything a change to a membership can touch: the members, the user's own role, which
 * decides what the page offers (ADR-0090), and the invites, which end with their sender's role. Nobody
 * waits for it: a slow answer must not hold a dialog open.
 */
export const refreshMemberships = async (qc: QueryClient, organizationId: string) => {
  const mine = organizationKeys.mine(organizationId);
  void qc.invalidateQueries({ queryKey: organizationKeys.members(organizationId) });
  await qc.invalidateQueries({ queryKey: mine });

  // After the role: the backend refuses the invites to someone who may no longer send any.
  const open = qc
    .getQueryData<UserOrganizationsResponse>(mine)
    ?.organizations.find(({ isCurrent }) => isCurrent);
  if (open?.organizationId === organizationId && canManageInvites(open.role)) {
    await invalidateInvites(qc, organizationId);
  }
};

const changeMembers = (
  qc: QueryClient,
  organizationId: string,
  change: (members: Member[]) => Member[],
) =>
  qc.setQueryData<MembersResponse>(
    organizationKeys.members(organizationId),
    (data) => data && { ...data, members: change(data.members) },
  );

/** Shows a member's new role at once, then asks again. */
export const applyRole = (
  qc: QueryClient,
  organizationId: string,
  { membershipId, role, isOwn }: { membershipId: string; role: MemberRole; isOwn: boolean },
) => {
  changeMembers(qc, organizationId, (members) =>
    members.map((member) => (member.membershipId === membershipId ? { ...member, role } : member)),
  );
  if (isOwn) {
    qc.setQueryData<UserOrganizationsResponse>(
      organizationKeys.mine(organizationId),
      (data) =>
        data && {
          ...data,
          organizations: data.organizations.map((organization) =>
            organization.organizationId === organizationId
              ? { ...organization, role }
              : organization,
          ),
        },
    );
  }
  void refreshMemberships(qc, organizationId);
};

/** Takes a removed member off the list at once, then asks again. */
export const dropMember = (qc: QueryClient, organizationId: string, membershipId: string) => {
  changeMembers(qc, organizationId, (members) =>
    members.filter((member) => member.membershipId !== membershipId),
  );
  void refreshMemberships(qc, organizationId);
};
