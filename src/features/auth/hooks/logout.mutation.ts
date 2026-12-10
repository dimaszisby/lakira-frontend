import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";

import { logoutUser } from "@/api/auth.api";
import { userAtom } from "@/src/services/state/atoms";

export function useLogoutUserMutation(
  onSuccess?: () => void | Promise<void>,
  onError?: (error: Error) => void,
) {
  const qc = useQueryClient();
  const setUser = useSetAtom(userAtom);

  const mutation = useMutation<void, Error, void>({
    mutationFn: logoutUser,
    // Nothing to clear here. `/api/auth/logout` clears both the session and the
    // refresh cookie itself, and a second round trip that cleared only one of
    // them is how they last fell out of step.
    //
    // Every query goes, not only the profile: the next person at a shared browser
    // must find none of this user's data in memory (S-19 of the 2026-11-28 audit).
    // The caller then loads a new document, which drops the router's cache too.
    onSuccess: async () => {
      setUser(null);
      qc.clear();
      await onSuccess?.();
    },
    onError,
  });

  const { mutateAsync, isPending, isError, error, isSuccess } = mutation;

  return {
    logoutUser: mutateAsync,
    isPending,
    isError,
    error,
    isSuccess,
  };
}
