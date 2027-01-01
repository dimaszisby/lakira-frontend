import { useMutation } from "@tanstack/react-query";

import type { ChangeEmailInput } from "@/types/api/zod-user.schema";

import { changeEmail } from "../api";

/**
 * Asks to change the signed-in user's email address; never retried, since each wrong password
 * counts. The profile is left alone: the address is still the old one.
 */
export const useChangeEmailMutation = () =>
  useMutation({
    mutationFn: (input: ChangeEmailInput) => changeEmail(input),
    retry: false,
  });
