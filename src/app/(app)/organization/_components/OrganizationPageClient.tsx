"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useAuthProfileQuery } from "@/features/auth/hooks/profile.query";
import InviteMemberForm from "@/features/organizations/components/InviteMemberForm";
import MemberList from "@/features/organizations/components/MemberList";
import OrganizationSwitcher from "@/features/organizations/components/OrganizationSwitcher";
import WaitingInvitesCard from "@/features/organizations/components/WaitingInvitesCard";
import { useOrganizationId } from "@/features/organizations/context";
import { useOrganizationMembers } from "@/features/organizations/hooks/members.query";
import { useMyOrganizations } from "@/features/organizations/hooks/my-organizations.query";
import { canManageInvites, canManageMembers, hasOneOwner } from "@/features/organizations/roles";
import { dropFromAddress } from "@/lib/drop-from-address";
import { NOT_LEFT_PARAM } from "@/lib/routes";
import { Card } from "@/ui/Card";
import { ErrorMessage } from "@/ui/ErrorMessage";

const NOT_LEFT =
  "Nothing was changed just now. Another organization had been opened in another tab, and this page shows that one.";

/** The page was loaded again, because "Leave" was pressed after another organization was opened (#428). */
const NotLeftNotice = () => {
  // From the address and not from the server: Back brings the server's part of the page back as it was,
  // and the message with it. Kept, because the flag is then dropped from the address.
  const searchParams = useSearchParams();
  const [isShown] = useState(() => searchParams.get(NOT_LEFT_PARAM) === "1");
  const ref = useRef<HTMLDivElement>(null);

  // An alert that is there when the page loads is not read out, so it gets the focus.
  useEffect(() => {
    if (!isShown) return;
    dropFromAddress(NOT_LEFT_PARAM);
    ref.current?.focus();
  }, [isShown]);

  // A card, because the colour of an error is too light for the page's own background.
  return isShown ? (
    <Card variant="primary" size="md">
      <div ref={ref} tabIndex={-1} className="focus:outline-none">
        <ErrorMessage message={NOT_LEFT} />
      </div>
    </Card>
  ) : null;
};

/**
 * The cards of the Organization page. What only some roles may do is left out for the others, and
 * its data is not asked for (ADR-0090). The invites stay last, and come once everything above them is
 * there, so nothing moves them.
 */
const OrganizationPageClient = () => {
  const pageOrganizationId = useOrganizationId();
  const { data, isFetched: isRoleFetched } = useMyOrganizations();
  const { data: profile, isFetched: isProfileFetched } = useAuthProfileQuery();
  const { data: membersData, isFetched: areMembersFetched } = useOrganizationMembers();
  // Another tab can have opened another organization since. The cards still ask for this page's, in
  // which the role is then not known.
  const ownRole = data?.organizations.find(
    ({ isCurrent, organizationId }) => isCurrent && organizationId === pageOrganizationId,
  )?.role;

  // An owner's button waits for the members. Without them nobody knows whether there is another owner,
  // and the backend refuses the only one.
  const isOwner = ownRole === "owner";
  const isOnlyOwner = isOwner && membersData !== undefined && hasOneOwner(membersData.members);
  const canLeave = isOwner ? areMembersFetched && !isOnlyOwner : ownRole !== undefined;

  return (
    <>
      <NotLeftNotice />
      <OrganizationSwitcher canLeave={canLeave} isOnlyOwner={isOnlyOwner} />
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
