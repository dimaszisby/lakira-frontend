import type { QueryClient } from "@tanstack/react-query";

import { organizationKeys } from "./keys";
import type { WaitingInvite } from "./types";

/** Refetch the member list after a membership changes. */
export const invalidateMembers = async (qc: QueryClient, organizationId: string) => {
  await qc.invalidateQueries({
    queryKey: organizationKeys.members(organizationId),
    exact: false,
  });
};

/** Refetch the invites that wait after one was sent. */
export const invalidateInvites = async (qc: QueryClient, organizationId: string) => {
  await qc.invalidateQueries({ queryKey: organizationKeys.invites(organizationId) });
};

/**
 * Takes an invite that no longer waits off the list. The list is then asked for again, without
 * waiting: a slow answer must not hold the dialog open.
 */
export const dropInvite = (qc: QueryClient, organizationId: string, inviteId: string) => {
  qc.setQueryData<WaitingInvite[]>(organizationKeys.invites(organizationId), (invites) =>
    invites?.filter((invite) => invite.inviteId !== inviteId),
  );
  void invalidateInvites(qc, organizationId);
};
