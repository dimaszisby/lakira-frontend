import { useMutation, useQueryClient } from "@tanstack/react-query";

import { removeMember } from "../api";
import { dropMember, refreshMemberships } from "../cache";
import { useOrganizationId } from "../context";

export const useRemoveMemberMutation = () => {
  const qc = useQueryClient();
  const organizationId = useOrganizationId();

  return useMutation<unknown, Error, string>({
    mutationFn: (membershipId) => removeMember(membershipId),
    onSuccess: (_data, membershipId) => dropMember(qc, organizationId, membershipId),
    // The page was out of date, or no answer came and the change may have been made.
    onError: () => void refreshMemberships(qc, organizationId),
    retry: false,
  });
};
