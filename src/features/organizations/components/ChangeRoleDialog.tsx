"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { RefObject } from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { ZodMessages } from "@/constants/zod-messages";
import { useUpdateMemberRoleMutation } from "@/features/organizations/hooks/update-role.mutation";
import {
  isUnanswered,
  ONLY_OWNER,
  outdatedReason,
} from "@/features/organizations/membership-refusal";
import { ROLE_LABEL } from "@/features/organizations/roles";
import type { Member, MemberRole } from "@/features/organizations/types";
import { useTellRefusal } from "@/hooks/useTellRefusal";
import { composeRefs } from "@/lib/compose-refs";
import { closeError } from "@/lib/show-error";
import { httpStatusFrom } from "@/services/api/http-status";
import { passwordPromptError } from "@/services/api/passwordPromptError";
import { refusalMessage } from "@/services/api/refusalMessage";
import { Button } from "@/ui/Button";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { FormField } from "@/ui/FormField";
import { Modal } from "@/ui/Modal";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { TextField } from "@/ui/TextField";

/** Whose role is changed, as it was when the dialog opened. */
export type RoleTarget = { member: Member; isOwn: boolean };

type ChangeRoleDialogProps = {
  /** `null` keeps the dialog closed. */
  target: RoleTarget | null;
  onClose: () => void;
  /** Nothing is left to do here, with a sentence that says why. The caller closes the dialog. */
  onDone: (message: string) => void;
};

const ROLES: MemberRole[] = ["member", "admin", "owner"];

const roleOption = (role: MemberRole) => ({ value: role, label: ROLE_LABEL[role] });

/** What the chosen role means, said before it is given. */
const effectOf = (role: MemberRole, { member, isOwn }: RoleTarget): string => {
  if (role === member.role) return isOwn ? "Your role now." : "Their role now.";
  if (isOwn) {
    const lost =
      role === "admin"
        ? "You will no longer be able to change roles or remove people."
        : "You will no longer be able to change roles, remove people or invite anyone, and the invites you sent stop working.";
    return `${lost} Only another owner can make you an owner again.`;
  }
  switch (role) {
    case "owner":
      return "An owner can invite and remove people, and change every role. That includes yours: they can remove you. They are told by email.";
    case "admin":
      return "An admin can invite people and cancel invites, but not change roles or remove anyone.";
    default:
      return "A member can't invite anyone. The invites they sent stop working.";
  }
};

const withArticle = (role: MemberRole) =>
  ({ owner: "an owner", admin: "an admin", member: "a member" })[role];

/** The password is only needed, and only sent, to make someone an owner. */
const schemaFor = (current: MemberRole) =>
  z
    .object({ role: z.enum(["owner", "admin", "member"]), currentPassword: z.string() })
    .superRefine(({ role, currentPassword }, ctx) => {
      if (role === current) {
        ctx.addIssue({
          code: "custom",
          path: ["role"],
          message: ZodMessages.membership.roleUnchanged,
        });
      } else if (role === "owner" && !currentPassword) {
        ctx.addIssue({
          code: "custom",
          path: ["currentPassword"],
          message: ZodMessages.user.currentPasswordRequired,
        });
      }
    });

type RoleInput = z.infer<ReturnType<typeof schemaFor>>;

/** Changes a member's role, the user's own included (#426). */
const ChangeRoleDialog = ({ target, onClose, onDone }: ChangeRoleDialogProps) => {
  const roleRef = useRef<HTMLInputElement>(null);
  const changing = useUpdateMemberRoleMutation();

  // Not while the role is being changed: the answer would come with nowhere to show it.
  const handleClose = () => {
    if (changing.isPending) return;
    changing.reset();
    onClose();
  };

  return (
    <Modal
      open={target !== null}
      onClose={handleClose}
      title={target?.isOwn ? "Change your role" : "Change role"}
      description={target ? `${target.member.username} (${target.member.email})` : undefined}
      // No `w-full`: the dialog's own insets size it, and that would push it off a phone's screen.
      className="max-w-md"
      initialFocusRef={roleRef}
    >
      {target ? (
        <ChangeRoleForm
          target={target}
          changing={changing}
          onClose={handleClose}
          onDone={onDone}
          roleRef={roleRef}
        />
      ) : null}
    </Modal>
  );
};

export default ChangeRoleDialog;

type ChangeRoleFormProps = Omit<ChangeRoleDialogProps, "target"> & {
  target: RoleTarget;
  changing: ReturnType<typeof useUpdateMemberRoleMutation>;
  /** The radio of the present role, which the dialog opens on. */
  roleRef: RefObject<HTMLInputElement | null>;
};

/** Mounted with the dialog's content, so no password is left for the next one. */
const ChangeRoleForm = ({ target, changing, onClose, onDone, roleRef }: ChangeRoleFormProps) => {
  const { member, isOwn } = target;
  const { mutateAsync, isPending, error, reset, variables } = changing;
  /** An earlier try in this dialog may have changed the role. */
  const mayBeDone = useRef(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const tellRefusal = useTellRefusal();

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<RoleInput>({
    resolver: zodResolver(schemaFor(member.role)),
    defaultValues: { role: member.role, currentPassword: "" },
  });
  const role = useWatch({ control, name: "role" });
  const isMakingOwner = role === "owner" && member.role !== "owner";

  /** Why nothing can be done from here any more, or an empty string. */
  const closingReason = useCallback(
    (failure: unknown, sent: MemberRole | undefined) =>
      // Making an owner has a 400 of its own, for a wrong password.
      isOwn && sent !== "owner" && httpStatusFrom(failure) === 400
        ? ONLY_OWNER
        : outdatedReason(failure, isOwn),
    [isOwn],
  );

  // One that closes the dialog is never shown in it.
  const refusal = useMemo(
    () => passwordPromptError(closingReason(error, variables?.role) ? null : error),
    [error, variables, closingReason],
  );
  const passwordError = errors.currentPassword?.message ?? refusal.onField;

  // To the field that is wrong, wherever Enter was pressed.
  useEffect(() => {
    if (refusal.onField || refusal.onForm) passwordRef.current?.focus();
  }, [refusal]);

  const focusPresentRole = useCallback(
    (group: HTMLDivElement | null) => {
      roleRef.current =
        group?.querySelector<HTMLInputElement>(`input[value="${member.role}"]`) ?? null;
    },
    [member.role, roleRef],
  );

  const changeRole = async (input: RoleInput) => {
    const { membershipId, username } = member;
    const refusalId = `change-role-${membershipId}`;
    reset();
    closeError(refusalId);
    try {
      await mutateAsync(
        input.role === "owner"
          ? { membershipId, isOwn, role: input.role, currentPassword: input.currentPassword }
          : { membershipId, isOwn, role: input.role },
      );
      onDone(`${isOwn ? "You are" : `${username} is`} now ${withArticle(input.role)}.`);
    } catch (failure) {
      const closing = closingReason(failure, input.role);
      const { onField, onForm } = passwordPromptError(failure);
      const message =
        closing && mayBeDone.current
          ? closing
          : refusalMessage(failure, {
              what: isOwn ? "Your role" : `The role of ${username}`,
              done: "changed",
              reason: closing || onField || onForm,
            });
      if (isUnanswered(failure)) mayBeDone.current = true;
      if (closing) {
        // The dialog stays mounted, and the next member may not see what was refused for this one.
        reset();
        onDone(message);
      }
      // The dialog cannot be closed while this runs, but Back leaves the page with it.
      tellRefusal(message, refusalId);
    }
  };

  // See the note in ForgotPasswordForm: onSubmit must receive a sync handler.
  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSubmit(
      (input) => void changeRole(input),
      (invalid) => {
        // The password field takes the focus by itself; the choice of a role is not one field.
        if (invalid.role) roleRef.current?.focus();
      },
    )(event);
  };

  const { ref: registerRef, ...passwordField } = register("currentPassword");

  return (
    <form
      method="post"
      noValidate
      onSubmit={handleFormSubmit}
      className="flex flex-col gap-6"
      aria-label="Change role"
    >
      {refusal.onForm ? <ErrorMessage message={refusal.onForm} /> : null}

      <Controller
        name="role"
        control={control}
        render={({ field }) => (
          <div ref={focusPresentRole}>
            <FormField error={errors.role?.message} description={effectOf(role, target)}>
              <FormField.Control>
                <SegmentedControl
                  aria-label="Role"
                  options={ROLES.map(roleOption)}
                  value={field.value}
                  onChange={(next) => field.onChange(next)}
                />
              </FormField.Control>
            </FormField>
          </div>
        )}
      />

      {isMakingOwner ? (
        <FormField invalid={!!passwordError} error={passwordError}>
          <FormField.Label>Your current password</FormField.Label>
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
      ) : null}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={isPending}>
          {isPending ? "Changing…" : "Change role"}
        </Button>
      </div>
    </form>
  );
};
