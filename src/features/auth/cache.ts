import type { QueryClient } from "@tanstack/react-query";

import type { UserAtom } from "@/src/services/state/atoms";

import type { Session } from "./api";
import { authKeys } from "./keys";

export const getCachedUserProfile = (qc: QueryClient) =>
  qc.getQueryData<UserAtom | null>(authKeys.profile());

export const setCachedUserProfile = (qc: QueryClient, user: UserAtom | null) =>
  qc.setQueryData<UserAtom | null>(authKeys.profile(), user);

export const invalidateUserProfile = async (qc: QueryClient) =>
  await qc.invalidateQueries({ queryKey: authKeys.profile() });

export const removeUserProfile = (qc: QueryClient) =>
  qc.removeQueries({ queryKey: authKeys.profile() });

export const invalidateSessions = async (qc: QueryClient) =>
  await qc.invalidateQueries({ queryKey: authKeys.sessions() });

/**
 * Takes what has just ended off the list: one session, or with `null` every one but the caller's.
 * The list is then asked for again, without waiting: a slow answer must not hold the dialog open.
 */
export const dropEndedSessions = (qc: QueryClient, endedId: string | null) => {
  qc.setQueryData<Session[]>(authKeys.sessions(), (sessions) =>
    sessions?.filter((session) => (endedId === null ? session.isCurrent : session.id !== endedId)),
  );
  void invalidateSessions(qc);
};
