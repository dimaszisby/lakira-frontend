"use client";

import { useMemo, useRef } from "react";

import {
  isNoLongerWaiting,
  useCancelInviteMutation,
} from "@/features/organizations/hooks/cancel-invite.mutation";
import type { WaitingInvite } from "@/features/organizations/types";
import { useTellRefusal } from "@/hooks/useTellRefusal";
import { closeError } from "@/lib/show-error";
import { handleApiError } from "@/services/api/handleApiError";
import { refusalMessage } from "@/services/api/refusalMessage";
import { Button } from "@/ui/Button";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { Modal } from "@/ui/Modal";

export type InviteOutcome = {
  message: string;
  /** The invite that was cancelled just now. The message is outdated once its address has a new one. */
  cancelled?: WaitingInvite;
};

type CancelInviteDialogProps = {
  /** `null` keeps the dialog closed. */
  invite: WaitingInvite | null;
  onClose: () => void;
  /** The invite no longer waits. The caller closes the dialog and says what happened. */
  onGone: (outcome: InviteOutcome) => void;
};

/** Asks first, then cancels one invite (#424). */
const CancelInviteDialog = ({ invite, onClose, onGone }: CancelInviteDialogProps) => {
  const keepRef = useRef<HTMLButtonElement>(null);
  const { mutateAsync, isPending, error, reset } = useCancelInviteMutation();
  const tellRefusal = useTellRefusal();
  // An invite that no longer waited closes the dialog, so it is never shown as an error.
  const refusal = useMemo(
    () => (error && !isNoLongerWaiting(error) ? handleApiError(error).join(", ") : ""),
    [error],
  );

  // Not while the invite is being cancelled: the answer would come with nowhere to show it.
  const handleClose = () => {
    if (isPending) return;
    reset();
    onClose();
  };

  const cancel = async (cancelled: WaitingInvite) => {
    const { inviteId, email } = cancelled;
    const refusalId = `cancel-invite-${inviteId}`;
    closeError(refusalId);
    try {
      await mutateAsync(inviteId);
      onGone({
        message: `The invite to ${email} was cancelled. Its link no longer works.`,
        cancelled,
      });
    } catch (failure) {
      if (isNoLongerWaiting(failure)) {
        // Not that nothing is left: sent again in the meantime, it waits under another id.
        onGone({
          message: `The invite to ${email} was already accepted, cancelled or sent again. The list shows what still waits.`,
        });
        return;
      }
      // The dialog cannot be closed while this runs, but Back leaves the page with it.
      const what = `The invite to ${email}`;
      tellRefusal(refusalMessage(failure, { what, done: "cancelled" }), refusalId);
    }
  };

  return (
    <Modal
      open={invite !== null}
      onClose={handleClose}
      title="Cancel this invite?"
      description={
        invite
          ? `The link sent to ${invite.email} will stop working. They won't be told.`
          : undefined
      }
      // No `w-full`: the dialog's own insets size it, and that would push it off a phone's screen.
      className="max-w-md"
      initialFocusRef={keepRef}
    >
      {invite ? (
        <div className="flex flex-col gap-6">
          {refusal ? <ErrorMessage message={refusal} /> : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button ref={keepRef} variant="ghost" onClick={handleClose} disabled={isPending}>
              Keep it
            </Button>
            <Button variant="destructive" loading={isPending} onClick={() => void cancel(invite)}>
              {isPending ? "Cancelling…" : "Cancel invite"}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
};

export default CancelInviteDialog;
