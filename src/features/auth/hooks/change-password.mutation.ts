import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { ChangePasswordInput } from "@/types/api/zod-user.schema";

import { changePassword } from "../api";
import { invalidateSessions } from "../cache";

/** Changes the signed-in user's password; never retried, since each wrong attempt counts. */
export const useChangePasswordMutation = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (input: ChangePasswordInput) => changePassword(input),
    // The backend ends every other session with it, and the Account page lists them.
    onSuccess: () => {
      void invalidateSessions(qc);
    },
    retry: false,
  });
};
