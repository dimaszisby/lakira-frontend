import { useMutation, useQueryClient } from "@tanstack/react-query";

import { makeOwner, updateMemberRole } from "../api";
import { applyRole, refreshMemberships } from "../cache";
import { useOrganizationId } from "../context";
import type { InvitableRole } from "../types";

export type RoleChange = {
  membershipId: string;
  /** The user's own membership, whose role decides what the page offers them. */
  isOwn: boolean;
} & ({ role: InvitableRole } | { role: "owner"; currentPassword: string });

const sendRole = (change: RoleChange) =>
  change.role === "owner"
    ? makeOwner(change.membershipId, change.currentPassword)
    : updateMemberRole(change.membershipId, change.role);

export const useUpdateMemberRoleMutation = () => {
  const qc = useQueryClient();
  const organizationId = useOrganizationId();

  return useMutation<unknown, Error, RoleChange>({
    mutationFn: sendRole,
    onSuccess: (_data, change) => applyRole(qc, organizationId, change),
    // The page was out of date, or no answer came and the change may have been made.
    onError: () => void refreshMemberships(qc, organizationId),
    retry: false,
  });
};
