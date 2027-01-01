"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { RefObject } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";

import { useChangeEmailMutation } from "@/features/auth/hooks/change-email.mutation";
import { useAuthProfileQuery } from "@/features/auth/hooks/profile.query";
import { useTellRefusal } from "@/hooks/useTellRefusal";
import { closeError } from "@/lib/show-error";
import { changeEmailError } from "@/services/api/passwordPromptError";
import { refusalMessage } from "@/services/api/refusalMessage";
import type { ChangeEmailInput } from "@/types/api/zod-user.schema";
import { changeEmailSchema } from "@/types/api/zod-user.schema";
import { Button } from "@/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui/Card";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { FormField } from "@/ui/FormField";
import { TextField } from "@/ui/TextField";

/** The message about a refusal, for someone who has left the page. */
const REFUSAL_ID = "change-email";

const EMPTY: ChangeEmailInput = { email: "", currentPassword: "" };

type ChangeEmailFormProps = {
  /** The address the account has now. */
  currentEmail: string;
};

/**
 * Asks to change the email address (#418). The backend changes nothing yet: it sends a link to the
 * new address, and the account keeps the old one until that link is opened.
 */
const ChangeEmailForm = ({ currentEmail }: ChangeEmailFormProps) => {
  const { mutateAsync, isPending, error, reset: resetMutation } = useChangeEmailMutation();
  const tellRefusal = useTellRefusal();
  const [sentTo, setSentTo] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<ChangeEmailInput>({
    resolver: zodResolver(changeEmailSchema),
    defaultValues: EMPTY,
  });

  const refusal = useMemo(() => changeEmailError(error), [error]);
  const emailError = errors.email?.message ?? refusal.onEmail;
  const passwordError = errors.currentPassword?.message ?? refusal.onCurrentPassword;
  const sentRef = useRef<HTMLParagraphElement>(null);

  // To the field that is wrong, wherever Enter was pressed.
  useEffect(() => {
    if (refusal.onCurrentPassword || refusal.onForm) setFocus("currentPassword");
    else if (refusal.onEmail) setFocus("email");
  }, [refusal, setFocus]);

  // After a success the fields are empty, so it goes to what happened, as in `ChangePasswordForm`.
  useEffect(() => {
    if (sentTo) sentRef.current?.focus();
  }, [sentTo]);

  const changeEmail = async (values: ChangeEmailInput) => {
    resetMutation();
    setSentTo(null);
    closeError(REFUSAL_ID);
    try {
      await mutateAsync(values);
      // No password stays in the form once it has been accepted.
      reset(EMPTY);
      setSentTo(values.email);
    } catch (failure) {
      const reason = Object.values(changeEmailError(failure)).filter(Boolean).join(", ");
      tellRefusal(
        refusalMessage(failure, { what: "The email address", done: "changed", reason }),
        REFUSAL_ID,
      );
    }
  };

  // See the note in ForgotPasswordForm: onSubmit must receive a sync handler.
  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSubmit((values) => void changeEmail(values))(event);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Email address</CardTitle>
        <CardDescription>
          Your address stays the same until you open the link we send to the new one.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          method="post"
          noValidate
          onSubmit={handleFormSubmit}
          className="flex flex-col gap-6"
          aria-label="Change email address"
        >
          {refusal.onForm ? <ErrorMessage message={refusal.onForm} /> : null}
          {sentTo ? (
            <SentMessage ref={sentRef} sentTo={sentTo} currentEmail={currentEmail} />
          ) : null}

          <FormField invalid={!!emailError} error={emailError}>
            <FormField.Label>New email address</FormField.Label>
            <FormField.Control>
              <TextField
                type="email"
                {...register("email")}
                autoComplete="email"
                invalid={!!emailError}
                required
              />
            </FormField.Control>
          </FormField>

          <FormField invalid={!!passwordError} error={passwordError}>
            <FormField.Label>Current password</FormField.Label>
            <FormField.Control>
              <TextField
                type="password"
                {...register("currentPassword")}
                autoComplete="current-password"
                invalid={!!passwordError}
                required
              />
            </FormField.Control>
          </FormField>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" loading={isPending || isSubmitting}>
              {isPending ? "Sending…" : "Change email address"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
};

export default ChangeEmailForm;

/**
 * The link usually opens in another tab, where it changes nothing in this one. So while this shows,
 * the profile counts as fresh for a second only, and coming back to this tab asks for it again, as
 * in `EmailVerificationNotice`.
 */
const PROFILE_STALE_MS = 1_000;

type SentMessageProps = {
  ref: RefObject<HTMLParagraphElement | null>;
  sentTo: string;
  currentEmail: string;
};

const SentMessage = ({ ref, sentTo, currentEmail }: SentMessageProps) => {
  useAuthProfileQuery({ staleTime: PROFILE_STALE_MS });
  // The backend keeps addresses in lower case.
  const isChanged = currentEmail.toLowerCase() === sentTo.toLowerCase();

  return (
    <p
      ref={ref}
      role="status"
      tabIndex={-1}
      className="break-words text-sm text-ink focus:outline-none"
    >
      {isChanged
        ? `Your email address is now ${currentEmail}. Sign in with it from now on.`
        : `We sent a link to ${sentTo}. Open it within 24 hours to finish. Until then, your address stays ${currentEmail}.`}
    </p>
  );
};
