import { z } from "zod";

import { ZodMessages } from "@/constants/zod-messages";
import {
  zEmail,
  zNewPassword,
  zPassword,
  zPasswordConfirmation,
  zPublicProfile,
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
 * The current password, where an action asks for it. Only required, not measured:
 * its rules are the ones it was set under, and the backend is what checks it.
 */
const zCurrentPassword = z.string().min(1, { message: ZodMessages.user.currentPasswordRequired });

/** Changing the password while signed in (#262). */
export const changePasswordSchema = z
  .object({
    currentPassword: zCurrentPassword,
    password: zNewPassword,
    passwordConfirmation: zPasswordConfirmation,
  })
  .refine((values) => values.password === values.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: ZodMessages.user.passwordMismatch,
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** Asking to change the email address: it changes once the new one confirms it (#418). */
export const changeEmailSchema = z.object({ email: zEmail, currentPassword: zCurrentPassword });
export type ChangeEmailInput = z.infer<typeof changeEmailSchema>;

/** Ending one session or all the others (#334). */
export const endSessionSchema = z.object({ currentPassword: zCurrentPassword });
export type EndSessionFormInput = z.infer<typeof endSessionSchema>;
