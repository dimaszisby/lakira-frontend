"use client";

import { useMemo } from "react";

import { useOrganizationMembers } from "@/features/organizations/hooks/members.query";
import { ROLE_LABEL } from "@/features/organizations/roles";
import { handleApiError } from "@/services/api/handleApiError";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui/Card";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { SkeletonLoader } from "@/ui/SkeletonLoader";

const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  invited: "Invited",
  removed: "Removed",
};

const MemberList = () => {
  const { data, isPending, error } = useOrganizationMembers();
  const serverErrorMsg = useMemo(() => (error ? handleApiError(error).join(", ") : ""), [error]);
  const members = data?.members ?? [];

  return (
    <Card variant="primary" size="md">
      <CardHeader>
        <CardTitle>Members</CardTitle>
        <CardDescription>Everyone with access to this organization.</CardDescription>
      </CardHeader>

      <CardContent>
        {serverErrorMsg ? <ErrorMessage message={serverErrorMsg} className="mb-2" /> : null}

        {isPending ? <SkeletonLoader /> : null}

        {!isPending && members.length === 0 && !serverErrorMsg ? (
          <p className="text-body2">No members yet.</p>
        ) : null}

        {members.length > 0 ? (
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Organization members</caption>
            <thead>
              <tr className="text-ink-secondary">
                <th scope="col" className="py-2">
                  Member
                </th>
                <th scope="col" className="py-2">
                  Role
                </th>
                <th scope="col" className="py-2">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.membershipId} className="border-t border-surface2">
                  {/* A long name or address breaks anywhere: on a narrow phone it pushed the other two
                      columns off the screen. */}
                  <td className="py-3 pr-4 [overflow-wrap:anywhere]">
                    <span className="block font-medium text-ink">{member.username}</span>
                    <span className="block text-ink-secondary">{member.email}</span>
                  </td>
                  <td className="py-3 pr-4">{ROLE_LABEL[member.role] ?? member.role}</td>
                  <td className="py-3">{STATUS_LABEL[member.status] ?? member.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </CardContent>
    </Card>
  );
};

export default MemberList;
