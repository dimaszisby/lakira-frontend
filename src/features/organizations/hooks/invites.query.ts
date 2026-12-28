import { useQuery } from "@tanstack/react-query";

import { listWaitingInvites } from "../api";
import { useOrganizationId } from "../context";
import { organizationKeys } from "../keys";

/** The invites that wait. For an owner or an admin only: the backend answers a member 403. */
export const useWaitingInvites = () => {
  const organizationId = useOrganizationId();

  return useQuery({
    queryKey: organizationKeys.invites(organizationId),
    queryFn: ({ signal }) => listWaitingInvites(organizationId, { signal }),
  });
};
