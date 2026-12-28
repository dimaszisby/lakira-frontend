"use client";

import InviteMemberForm from "@/features/organizations/components/InviteMemberForm";
import MemberList from "@/features/organizations/components/MemberList";
import OrganizationSwitcher from "@/features/organizations/components/OrganizationSwitcher";
import WaitingInvitesCard from "@/features/organizations/components/WaitingInvitesCard";
import { useOrganizationId } from "@/features/organizations/context";
import { useMyOrganizations } from "@/features/organizations/hooks/my-organizations.query";
import { canManageInvites } from "@/features/organizations/roles";

/**
 * The cards of the Organization page. What only some roles may do is left out for the others, and
 * its data is not asked for (ADR-0090). The invites stay last: they come once the role is known, so
 * nothing above them moves.
 */
const OrganizationPageClient = () => {
  const pageOrganizationId = useOrganizationId();
  const { data } = useMyOrganizations();
  // Another tab can have opened another organization since. The cards still ask for this page's, in
  // which the role is then not known.
  const ownRole = data?.organizations.find(
    ({ isCurrent, organizationId }) => isCurrent && organizationId === pageOrganizationId,
  )?.role;

  return (
    <>
      <OrganizationSwitcher />
      <MemberList />
      {canManageInvites(ownRole) ? (
        <>
          <InviteMemberForm />
          <WaitingInvitesCard />
        </>
      ) : null}
    </>
  );
};

export default OrganizationPageClient;
