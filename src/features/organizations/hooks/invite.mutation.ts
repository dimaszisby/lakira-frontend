import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { InviteMemberInput } from "../api";
import { inviteMember } from "../api";
import { invalidateInvites } from "../cache";
import { useOrganizationId } from "../context";

export const useInviteMemberMutation = (onSuccess?: () => void) => {
  const qc = useQueryClient();
  const organizationId = useOrganizationId();

  return useMutation<unknown, Error, InviteMemberInput>({
    mutationFn: (input) => inviteMember(organizationId, input),
    onSuccess: async () => {
      // The members stay as they are until the invite is accepted.
      await invalidateInvites(qc, organizationId);
      onSuccess?.();
    },
    retry: false,
  });
};
