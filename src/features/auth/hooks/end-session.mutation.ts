import { useMutation, useQueryClient } from "@tanstack/react-query";

import { httpStatusFrom } from "@/services/api/http-status";

import { endOtherSessions, endSession } from "../api";
import { dropEndedSessions } from "../cache";

export type EndSessionInput = {
  /** The session to end, or `null` for every one but the caller's. */
  sessionId: string | null;
  currentPassword: string;
};

/** What a 404 means: the session had ended before this asked, so there is nothing left to do. */
export const isAlreadyEnded = (error: unknown): boolean => httpStatusFrom(error) === 404;

/** Ends one of the user's sessions or all the others; never retried, since wrong passwords count. */
export const useEndSessionMutation = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ sessionId, currentPassword }: EndSessionInput) =>
      sessionId === null
        ? endOtherSessions({ currentPassword })
        : endSession(sessionId, { currentPassword }),
    onSuccess: (_data, { sessionId }) => dropEndedSessions(qc, sessionId),
    onError: (error, { sessionId }) => {
      if (isAlreadyEnded(error)) dropEndedSessions(qc, sessionId);
    },
    retry: false,
  });
};
