"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { RefObject } from "react";
import { useEffect, useMemo, useRef } from "react";
import { useForm } from "react-hook-form";

import { isAlreadyEnded, useEndSessionMutation } from "@/features/auth/hooks/end-session.mutation";
import { passwordPromptError } from "@/features/auth/password-prompt-error";
import { useTellRefusal } from "@/hooks/useTellRefusal";
import { composeRefs } from "@/lib/compose-refs";
import { closeError } from "@/lib/show-error";
import { refusalMessage } from "@/services/api/refusalMessage";
import type { EndSessionFormInput } from "@/types/api/zod-user.schema";
import { endSessionSchema } from "@/types/api/zod-user.schema";
import { Button } from "@/ui/Button";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { FormField } from "@/ui/FormField";
import { Modal } from "@/ui/Modal";
import { TextField } from "@/ui/TextField";

/** What the dialog is about to end. */
export type EndSessionTarget = { kind: "one"; id: string; browser: string } | { kind: "others" };

type EndSessionDialogProps = {
  /** `null` keeps the dialog closed. */
  target: EndSessionTarget | null;
  onClose: () => void;
  /** The session is over, with a sentence that says so. The caller closes the dialog. */
  onEnded: (message: string) => void;
};

/**
 * What the backend does, said before and after: an ended session cannot renew itself, but the access
 * token it holds works until it expires (lakira-backend ADR-0131).
 */
const copyFor = (target: EndSessionTarget) =>
  target.kind === "one"
    ? {
        title: "End this session?",
        description: `${target.browser} will be signed out. It can keep working for up to 15 minutes.`,
        submit: "End session",
        ended: `${target.browser} was signed out. It can keep working for up to 15 minutes.`,
        alreadyEnded: `${target.browser} was already signed out.`,
        subject: { what: `The session in ${target.browser}` },
      }
    : {
        title: "End all other sessions?",
        description:
          "Every device but this one will be signed out. They can keep working for up to 15 minutes.",
        submit: "End all other sessions",
        ended:
          "You were signed out everywhere else. Those devices can keep working for up to 15 minutes.",
        alreadyEnded: "Those sessions had already ended.",
        subject: { what: "Your other sessions", isPlural: true },
      };

/** Asks for the current password, then ends one session or all the others (#334). */
const EndSessionDialog = ({ target, onClose, onEnded }: EndSessionDialogProps) => {
  const passwordRef = useRef<HTMLInputElement>(null);
  const ending = useEndSessionMutation();
  const copy = target ? copyFor(target) : null;

  // Not while a session is being ended: the answer would come with nowhere to show it.
  const handleClose = () => {
    if (ending.isPending) return;
    ending.reset();
    onClose();
  };

  return (
    <Modal
      open={target !== null}
      onClose={handleClose}
      title={copy?.title}
      description={copy?.description}
      // No `w-full`: the dialog's own insets size it, and that would push it off a phone's screen.
      className="max-w-md"
      initialFocusRef={passwordRef}
    >
      {target ? (
        <EndSessionForm
          target={target}
          ending={ending}
          onClose={handleClose}
          onEnded={onEnded}
          passwordRef={passwordRef}
        />
      ) : null}
    </Modal>
  );
};

export default EndSessionDialog;

type EndSessionFormProps = Omit<EndSessionDialogProps, "target"> & {
  target: EndSessionTarget;
  ending: ReturnType<typeof useEndSessionMutation>;
  passwordRef: RefObject<HTMLInputElement | null>;
};

/** Mounted with the dialog's content, so no password is left for the next one. */
const EndSessionForm = ({ target, ending, onClose, onEnded, passwordRef }: EndSessionFormProps) => {
  const { mutateAsync, isPending, error, reset } = ending;
  const tellRefusal = useTellRefusal();
  const copy = copyFor(target);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<EndSessionFormInput>({
    resolver: zodResolver(endSessionSchema),
    defaultValues: { currentPassword: "" },
  });

  // A session that had already ended closes the dialog, so it is never shown as an error.
  const refusal = useMemo(() => passwordPromptError(isAlreadyEnded(error) ? null : error), [error]);
  const passwordError = errors.currentPassword?.message ?? refusal.onField;

  // To the field that is wrong, wherever Enter was pressed.
  useEffect(() => {
    if (refusal.onField || refusal.onForm) passwordRef.current?.focus();
  }, [refusal, passwordRef]);

  const endSessions = async (currentPassword: string) => {
    const sessionId = target.kind === "one" ? target.id : null;
    const refusalId = `end-session-${sessionId ?? "others"}`;
    reset();
    closeError(refusalId);
    try {
      await mutateAsync({ sessionId, currentPassword });
      onEnded(copy.ended);
    } catch (failure) {
      if (isAlreadyEnded(failure)) {
        onEnded(copy.alreadyEnded);
        return;
      }
      // The dialog cannot be closed while this runs, but Back leaves the page with it.
      const { onField, onForm } = passwordPromptError(failure);
      const reason = onField || onForm;
      tellRefusal(refusalMessage(failure, { ...copy.subject, done: "ended", reason }), refusalId);
    }
  };

  // See the note in ForgotPasswordForm: onSubmit must receive a sync handler.
  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSubmit(({ currentPassword }) => void endSessions(currentPassword))(event);
  };

  const { ref: registerRef, ...passwordField } = register("currentPassword");

  return (
    <form
      method="post"
      noValidate
      onSubmit={handleFormSubmit}
      className="flex flex-col gap-6"
      aria-label={copy.submit}
    >
      {refusal.onForm ? <ErrorMessage message={refusal.onForm} /> : null}

      <FormField invalid={!!passwordError} error={passwordError}>
        <FormField.Label>Current password</FormField.Label>
        <FormField.Control>
          <TextField
            type="password"
            {...passwordField}
            ref={composeRefs(registerRef, passwordRef)}
            autoComplete="current-password"
            invalid={!!passwordError}
            required
          />
        </FormField.Control>
      </FormField>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" loading={isPending}>
          {isPending ? "Ending…" : copy.submit}
        </Button>
      </div>
    </form>
  );
};
