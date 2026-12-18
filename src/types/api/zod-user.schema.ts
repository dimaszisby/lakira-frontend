import { z } from "zod";

import { ZodMessages } from "@/constants/zod-messages";
import {
  zEmail,
  zNewPassword,
  zPassword,
  zPasswordConfirmation,
  zPublicProfile,
  zRole,
  zUsername,
} from "@/constants/zod-rules";

export const createUserSchema = z.object({
  body: z
    .object({
      username: zUsername,
      email: zEmail,
      password: zNewPassword,
      passwordConfirmation: zPasswordConfirmation,
      isPublicProfile: zPublicProfile,
      role: zRole,
    })
    .refine((data) => data.password === data.passwordConfirmation, {
      message: ZodMessages.user.passwordMismatch,
      path: ["passwordConfirmation"],
    }),
});

/**
 * The contract's `UpdateUserRequest` (#301): the profile only. The backend refuses `password` and
 * `email` with a 400, since they change through `POST /auth/change-password` and
 * `POST /auth/change-email`, and ignores any other key. No field has a default: zod 4 applies a
 * default inside `.optional()`, so `zPublicProfile` here would turn a rename into a request that
 * also makes the profile public.
 */
export const updateUserSchema = z.object({
  body: z.object({
    username: zUsername.optional(),
    isPublicProfile: z.boolean().optional(),
  }),
});

export const loginUserSchema = z.object({
  body: z.object({
    email: zEmail,
    password: zPassword,
  }),
});

/**
 * Account-recovery schemas.
 *
 * Kept beside the other user schemas rather than in the feature module, so all
 * user-shaped validation stays in one place.
 */
export const forgotPasswordSchema = z.object({
  email: zEmail,
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    password: zNewPassword,
    passwordConfirmation: zPasswordConfirmation,
  })
  // Confirmation is checked here rather than in the component so the error
  // attaches to the field the user has to fix.
  .refine((values) => values.password === values.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: ZodMessages.user.passwordMismatch,
  });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/**
 * Changing the password while signed in (#262). The current password is only
 * required, not measured: its rules are the ones it was set under, and the
 * backend is what checks it.
 */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, { message: ZodMessages.user.currentPasswordRequired }),
    password: zNewPassword,
    passwordConfirmation: zPasswordConfirmation,
  })
  .refine((values) => values.password === values.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: ZodMessages.user.passwordMismatch,
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
