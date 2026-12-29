import { useMutation, useQueryClient } from "@tanstack/react-query";

import { hardNavigate } from "@/lib/hard-navigate";
import { authRoutes } from "@/lib/routes";
import { httpStatusFrom } from "@/services/api/http-status";

import { leaveOrganization } from "../api";
import { refreshMemberships } from "../cache";
import { useOrganizationId } from "../context";
import { isUnanswered } from "../membership-refusal";

/**
 * Another organization is open by now, so this try left nothing and the page is out of date. Another tab
 * switched, or left this one before.
 */
export const isOtherOrganizationOpen = (error: unknown): boolean => httpStatusFrom(error) === 403;

/** The other owners stepped down or left since the page was loaded. */
export const isOnlyOwnerRefusal = (error: unknown): boolean => httpStatusFrom(error) === 400;

/**
 * Leave the organization that is open, then reload into the one the session goes on in, as
 * `useSwitchOrganizationMutation` does and for the same reasons (ADR-0020, ADR-0025).
 *
 * When another organization is open by now, the Organization page is loaded again for that one, and
 * says that nothing was left. Every other failure is the caller's to show.
 */
export const useLeaveOrganizationMutation = () => {
  const qc = useQueryClient();
  const pageOrganizationId = useOrganizationId();

  return useMutation<void, Error, string>({
    mutationFn: async (organizationId) => {
      await leaveOrganization(organizationId);
      hardNavigate(authRoutes.afterAuth());
    },
    onError: (error) => {
      if (isOtherOrganizationOpen(error)) hardNavigate(authRoutes.notLeft());
      // The page did not know that they are the only owner, or no answer came and they may have left.
      else if (isOnlyOwnerRefusal(error) || isUnanswered(error)) {
        void refreshMemberships(qc, pageOrganizationId);
      }
    },
    retry: false,
  });
};
