"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { zEmail } from "@/constants/zod-rules";
import { useInviteMemberMutation } from "@/features/organizations/hooks/invite.mutation";
import { useTellRefusal } from "@/hooks/useTellRefusal";
import { closeError } from "@/lib/show-error";
import { handleApiError } from "@/services/api/handleApiError";
import { refusalMessage } from "@/services/api/refusalMessage";
import { Button } from "@/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui/Card";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { FormField } from "@/ui/FormField";
import { TextField } from "@/ui/TextField";

// `owner` is assigned by the backend on creation and is not invitable.
const inviteSchema = z.object({
  email: zEmail,
  role: z.enum(["admin", "member"]),
});

type InviteInput = z.infer<typeof inviteSchema>;

const InviteMemberForm = () => {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<InviteInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { role: "member" },
  });

  const { mutateAsync, isPending, isSuccess, error } = useInviteMemberMutation(() => reset());
  const tellRefusal = useTellRefusal();
  const serverErrorMsg = useMemo(() => (error ? handleApiError(error).join(", ") : ""), [error]);
  const isSaving = isPending || isSubmitting;

  const invite = async (values: InviteInput) => {
    const refusalId = `invite-${values.email}`;
    closeError(refusalId);
    try {
      await mutateAsync(values);
    } catch (failure) {
      const what = `The invitation to ${values.email}`;
      tellRefusal(refusalMessage(failure, { what, done: "sent" }), refusalId);
    }
  };

  // onSubmit must receive a sync handler; handleSubmit returns a promise.
  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleSubmit((values) => void invite(values))(event);
  };

  return (
    <Card variant="primary" size="md">
      <CardHeader>
        <CardTitle>Invite a member</CardTitle>
        <CardDescription>
          They will receive an email with a link to join this organization.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form method="post" noValidate onSubmit={handleFormSubmit} className="flex flex-col gap-6">
          {serverErrorMsg ? <ErrorMessage message={serverErrorMsg} className="mb-2" /> : null}

          {/* Re-inviting replaces a pending invite (lakira-backend #284), so sending again is
              always the remedy for an email that never arrived (#169). */}
          {isSuccess ? (
            <p role="status" className="text-body2">
              Invitation sent. If it doesn&apos;t arrive, send it again.
            </p>
          ) : null}

          <FormField invalid={!!errors.email} error={errors.email?.message}>
            <FormField.Label>Email</FormField.Label>
            <FormField.Control>
              <TextField
                placeholder="e.g., teammate@example.com"
                {...register("email")}
                invalid={!!errors.email}
                required
              />
            </FormField.Control>
          </FormField>

          <FormField invalid={!!errors.role} error={errors.role?.message}>
            <FormField.Label>Role</FormField.Label>
            <FormField.Control>
              <select
                {...register("role")}
                className="rounded border border-surface2 bg-surface p-2 text-ink"
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
            </FormField.Control>
          </FormField>

          <Button type="submit" variant="primary" loading={isSaving}>
            {isPending ? "Sending…" : "Send invitation"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
};

export default InviteMemberForm;
