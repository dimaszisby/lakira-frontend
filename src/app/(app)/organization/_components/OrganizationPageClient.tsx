"use client";

import { useAuthProfileQuery } from "@/features/auth/hooks/profile.query";
import InviteMemberForm from "@/features/organizations/components/InviteMemberForm";
import MemberList from "@/features/organizations/components/MemberList";
import OrganizationSwitcher from "@/features/organizations/components/OrganizationSwitcher";
import WaitingInvitesCard from "@/features/organizations/components/WaitingInvitesCard";
import { useOrganizationId } from "@/features/organizations/context";
import { useOrganizationMembers } from "@/features/organizations/hooks/members.query";
import { useMyOrganizations } from "@/features/organizations/hooks/my-organizations.query";
import { canManageInvites, canManageMembers } from "@/features/organizations/roles";

/**
 * The cards of the Organization page. What only some roles may do is left out for the others, and
 * its data is not asked for (ADR-0090). The invites stay last, and come once everything above them is
 * there, so nothing moves them.
 */
const OrganizationPageClient = () => {
  const pageOrganizationId = useOrganizationId();
  const { data, isFetched: isRoleFetched } = useMyOrganizations();
  const { data: profile, isFetched: isProfileFetched } = useAuthProfileQuery();
  const { isFetched: areMembersFetched } = useOrganizationMembers();
  // Another tab can have opened another organization since. The cards still ask for this page's, in
  // which the role is then not known.
  const ownRole = data?.organizations.find(
    ({ isCurrent, organizationId }) => isCurrent && organizationId === pageOrganizationId,
  )?.role;

  return (
    <>
      <OrganizationSwitcher />
      <MemberList
        ownUserId={profile?.id}
        canManage={canManageMembers(ownRole) && profile !== undefined}
        isRoleLoading={!isRoleFetched || !isProfileFetched}
      />
      {canManageInvites(ownRole) && isProfileFetched && areMembersFetched ? (
        <>
          <InviteMemberForm />
          <WaitingInvitesCard />
        </>
      ) : null}
    </>
  );
};

export default OrganizationPageClient;
