"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useRef } from "react";
import { useForm } from "react-hook-form";

import { useChangePasswordMutation } from "@/features/auth/hooks/change-password.mutation";
import { INVITES_ENDED_MESSAGE } from "@/features/auth/password-messages";
import { useTellRefusal } from "@/hooks/useTellRefusal";
import { closeError } from "@/lib/show-error";
import { changePasswordError } from "@/services/api/passwordPromptError";
import { refusalMessage } from "@/services/api/refusalMessage";
import type { ChangePasswordInput } from "@/types/api/zod-user.schema";
import { changePasswordSchema } from "@/types/api/zod-user.schema";
import { Button } from "@/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui/Card";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { FormField } from "@/ui/FormField";
import { TextField } from "@/ui/TextField";

/**
 * What the backend did on success, stated on the page (#262): this session
 * goes on under a new refresh cookie, every other one ends, and reset links
 * sent before the change stop working (`POST /auth/change-password`), as do
 * the invites this user sent.
 */
export const PASSWORD_CHANGED_MESSAGE = `Password changed. You are still signed in here; every other device has been signed out, and reset links sent before now no longer work. ${INVITES_ENDED_MESSAGE}`;

/** The message about a refusal, for someone who has left the page. */
const REFUSAL_ID = "change-password";

const EMPTY: ChangePasswordInput = { currentPassword: "", password: "", passwordConfirmation: "" };

const ChangePasswordForm = () => {
  const {
    mutateAsync,
    isPending,
    isSuccess,
    error,
    reset: resetMutation,
  } = useChangePasswordMutation();
  const tellRefusal = useTellRefusal();

  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: EMPTY,
  });

  const refusal = useMemo(() => changePasswordError(error), [error]);
  const currentPasswordError = errors.currentPassword?.message ?? refusal.onCurrentPassword;
  const newPasswordError = errors.password?.message ?? refusal.onNewPassword;
  const isSaving = isPending || isSubmitting;
  const successRef = useRef<HTMLParagraphElement>(null);

  // To the field that is wrong, wherever Enter was pressed.
  useEffect(() => {
    if (refusal.onCurrentPassword || refusal.onForm) setFocus("currentPassword");
    else if (refusal.onNewPassword) setFocus("password");
  }, [refusal, setFocus]);

  // After a success the fields are empty, so it goes to what happened, as in `SessionsCard`.
  useEffect(() => {
    if (isSuccess) successRef.current?.focus();
  }, [isSuccess]);

  const changePassword = async (values: ChangePasswordInput) => {
    resetMutation();
    closeError(REFUSAL_ID);
    try {
      await mutateAsync(values);
      // No password stays in the form once it has been accepted.
      reset(EMPTY);
    } catch (failure) {
      const reason = Object.values(changePasswordError(failure)).filter(Boolean).join(", ");
      tellRefusal(
        refusalMessage(failure, { what: "The password", done: "changed", reason }),
        REFUSAL_ID,
      );
    }
  };

  // See the note in ForgotPasswordForm: onSubmit must receive a sync handler.
  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSubmit((values) => void changePassword(values))(event);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Password</CardTitle>
        <CardDescription>
          Changing it signs you out on every other device; this one stays signed in.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          method="post"
          noValidate
          onSubmit={handleFormSubmit}
          className="flex flex-col gap-6"
          aria-label="Change password"
        >
          {refusal.onForm ? <ErrorMessage message={refusal.onForm} /> : null}
          {isSuccess ? (
            <p
              ref={successRef}
              role="status"
              tabIndex={-1}
              className="text-sm text-ink focus:outline-none"
            >
              {PASSWORD_CHANGED_MESSAGE}
            </p>
          ) : null}

          <FormField invalid={!!currentPasswordError} error={currentPasswordError}>
            <FormField.Label>Current password</FormField.Label>
            <FormField.Control>
              <TextField
                type="password"
                {...register("currentPassword")}
                autoComplete="current-password"
                invalid={!!currentPasswordError}
                required
              />
            </FormField.Control>
          </FormField>

          <FormField invalid={!!newPasswordError} error={newPasswordError}>
            <FormField.Label>New password</FormField.Label>
            <FormField.Control>
              <TextField
                type="password"
                placeholder="At least 8 characters"
                {...register("password")}
                autoComplete="new-password"
                invalid={!!newPasswordError}
                required
              />
            </FormField.Control>
          </FormField>

          <FormField
            invalid={!!errors.passwordConfirmation}
            error={errors.passwordConfirmation?.message}
          >
            <FormField.Label>Confirm new password</FormField.Label>
            <FormField.Control>
              <TextField
                type="password"
                placeholder="Repeat the new password"
                {...register("passwordConfirmation")}
                autoComplete="new-password"
                invalid={!!errors.passwordConfirmation}
                required
              />
            </FormField.Control>
          </FormField>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" loading={isSaving}>
              {isPending ? "Updating…" : "Change password"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
};

export default ChangePasswordForm;
