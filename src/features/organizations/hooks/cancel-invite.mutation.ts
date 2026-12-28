import { useMutation, useQueryClient } from "@tanstack/react-query";

import { httpStatusFrom } from "@/services/api/http-status";

import { cancelInvite } from "../api";
import { dropInvite } from "../cache";
import { useOrganizationId } from "../context";

/**
 * What a 404 means: this invite was accepted, cancelled or sent again under another id, or its
 * sender lost the role to send it, before this asked.
 */
export const isNoLongerWaiting = (error: unknown): boolean => httpStatusFrom(error) === 404;

export const useCancelInviteMutation = () => {
  const qc = useQueryClient();
  const organizationId = useOrganizationId();

  return useMutation<unknown, Error, string>({
    mutationFn: (inviteId) => cancelInvite(inviteId),
    onSuccess: (_data, inviteId) => dropInvite(qc, organizationId, inviteId),
    onError: (error, inviteId) => {
      if (isNoLongerWaiting(error)) dropInvite(qc, organizationId, inviteId);
    },
    retry: false,
  });
};
