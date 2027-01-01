import { useMutation, useQueryClient } from "@tanstack/react-query";

import { confirmEmailChange } from "../api";
import { invalidateUserProfile } from "../cache";

/** Completes an email change with the token from its link; never retried by itself, as it is single-use. */
export const useConfirmEmailChangeMutation = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (token: string) => confirmEmailChange(token),
    onSuccess: () => {
      void invalidateUserProfile(qc);
    },
    retry: false,
  });
};
