"use client";

import { useMemo, useRef } from "react";

import { useRemoveMemberMutation } from "@/features/organizations/hooks/remove-member.mutation";
import { isUnanswered, outdatedReason } from "@/features/organizations/membership-refusal";
import type { Member } from "@/features/organizations/types";
import { useTellRefusal } from "@/hooks/useTellRefusal";
import { closeError } from "@/lib/show-error";
import { handleApiError } from "@/services/api/handleApiError";
import { refusalMessage } from "@/services/api/refusalMessage";
import { Button } from "@/ui/Button";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { Modal } from "@/ui/Modal";

type RemoveMemberDialogProps = {
  /** `null` keeps the dialog closed. */
  member: Member | null;
  onClose: () => void;
  /** Nothing is left to do here, with a sentence that says why. The caller closes the dialog. */
  onDone: (message: string) => void;
};

/** Asks first, then removes one member from the organization (#426). */
const RemoveMemberDialog = ({ member, onClose, onDone }: RemoveMemberDialogProps) => {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const { mutateAsync, isPending, error, reset } = useRemoveMemberMutation();
  const tellRefusal = useTellRefusal();
  /** An earlier try in this dialog may have removed them. */
  const mayBeDone = useRef(false);
  const refusal = useMemo(
    () => (error && !outdatedReason(error) ? handleApiError(error).join(", ") : ""),
    [error],
  );

  // The dialog stays mounted, and the next member may not see what was refused for this one.
  const forget = () => {
    mayBeDone.current = false;
    reset();
  };

  // Not while the member is being removed: the answer would come with nowhere to show it.
  const handleClose = () => {
    if (isPending) return;
    forget();
    onClose();
  };

  const remove = async ({ membershipId, username }: Member) => {
    const refusalId = `remove-member-${membershipId}`;
    closeError(refusalId);
    try {
      await mutateAsync(membershipId);
      forget();
      onDone(`${username} was removed and no longer has access.`);
    } catch (failure) {
      const outdated = outdatedReason(failure);
      const message =
        outdated && mayBeDone.current
          ? outdated
          : refusalMessage(failure, {
              what: username,
              done: "removed",
              ...(outdated ? { reason: outdated } : {}),
            });
      if (isUnanswered(failure)) mayBeDone.current = true;
      if (outdated) {
        forget();
        onDone(message);
      }
      // The dialog cannot be closed while this runs, but Back leaves the page with it.
      tellRefusal(message, refusalId);
    }
  };

  return (
    <Modal
      open={member !== null}
      onClose={handleClose}
      title="Remove this member?"
      description={
        member
          ? `${member.username} (${member.email}) loses access at once. What they recorded stays, and the invites they sent stop working.`
          : undefined
      }
      // No `w-full`: the dialog's own insets size it, and that would push it off a phone's screen.
      className="max-w-md"
      initialFocusRef={cancelRef}
    >
      {member ? (
        <div className="flex flex-col gap-6">
          {refusal ? <ErrorMessage message={refusal} /> : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button ref={cancelRef} variant="ghost" onClick={handleClose} disabled={isPending}>
              Cancel
            </Button>
            <Button variant="destructive" loading={isPending} onClick={() => void remove(member)}>
              {isPending ? "Removing…" : "Remove"}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
};

export default RemoveMemberDialog;
