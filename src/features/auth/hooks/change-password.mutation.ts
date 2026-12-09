import { useMutation } from "@tanstack/react-query";

import type { ChangePasswordInput } from "@/types/api/zod-user.schema";

import { changePassword } from "../api";

/** Changes the signed-in user's password; never retried, since each wrong attempt counts. */
export const useChangePasswordMutation = () =>
  useMutation({
    mutationFn: (input: ChangePasswordInput) => changePassword(input),
    retry: false,
  });
