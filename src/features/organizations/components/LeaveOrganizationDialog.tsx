"use client";

import { useMemo, useRef } from "react";

import {
  isOnlyOwnerRefusal,
  isOtherOrganizationOpen,
  useLeaveOrganizationMutation,
} from "@/features/organizations/hooks/leave-organization.mutation";
import { isUnanswered, ONLY_OWNER } from "@/features/organizations/membership-refusal";
import { canManageInvites } from "@/features/organizations/roles";
import type { UserOrganization } from "@/features/organizations/types";
import { useTellRefusal } from "@/hooks/useTellRefusal";
import { closeError } from "@/lib/show-error";
import { handleApiError } from "@/services/api/handleApiError";
import { refusalMessage } from "@/services/api/refusalMessage";
import { Button } from "@/ui/Button";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { Modal } from "@/ui/Modal";

type LeaveOrganizationDialogProps = {
  /** The organization that is open. `null` keeps the dialog closed. */
  organization: UserOrganization | null;
  /** Where the session goes on. Without one, the backend makes a new organization. */
  next?: UserOrganization;
  onClose: () => void;
  /** The user cannot leave after all, with a sentence that says why. The caller closes the dialog. */
  onRefused: (message: string) => void;
};

const consequences = ({ name, role }: UserOrganization, next?: UserOrganization) =>
  [
    `You lose access to ${name} at once.`,
    canManageInvites(role)
      ? "What you recorded stays there, and the invites you sent stop working."
      : "What you recorded stays there.",
    "To come back, you need a new invite.",
    next
      ? `Afterwards you are in ${next.name}.`
      : "This is your only organization, so you get a new, empty one.",
  ].join(" ");

/**
 * Asks first, then leaves the organization that is open (#428). A new page loads after that, so this
 * never renders the "after" state.
 */
const LeaveOrganizationDialog = ({
  organization,
  next,
  onClose,
  onRefused,
}: LeaveOrganizationDialogProps) => {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const { mutateAsync, isPending, isSuccess, error, reset } = useLeaveOrganizationMutation();
  const tellRefusal = useTellRefusal();
  /** An earlier try in this dialog may have ended the membership. */
  const mayBeDone = useRef(false);

  // The next page is on its way in the last two cases, and the buttons must not come back before it.
  const isLeaving = isPending || isSuccess || isOtherOrganizationOpen(error);
  const refusal = useMemo(
    () =>
      error && !isOtherOrganizationOpen(error) && !isOnlyOwnerRefusal(error)
        ? handleApiError(error).join(", ")
        : "",
    [error],
  );

  // The dialog stays mounted, and a refusal is not for the next time it opens.
  const forget = () => {
    mayBeDone.current = false;
    reset();
  };

  const handleClose = () => {
    if (isLeaving) return;
    forget();
    onClose();
  };

  const leave = async ({ organizationId, name }: UserOrganization) => {
    const refusalId = `leave-${organizationId}`;
    closeError(refusalId);
    try {
      await mutateAsync(organizationId);
    } catch (failure) {
      // The page that loads now says it.
      if (isOtherOrganizationOpen(failure)) return;

      const isOnlyOwner = isOnlyOwnerRefusal(failure);
      // A 400 says that they are still in it, whatever came of an earlier try.
      const isUncertain = mayBeDone.current && !isOnlyOwner;
      const message = isUncertain
        ? handleApiError(failure).join(", ")
        : refusalMessage(failure, {
            what: `"${name}"`,
            done: "left",
            ...(isOnlyOwner ? { reason: ONLY_OWNER } : {}),
          });
      if (isUnanswered(failure)) mayBeDone.current = true;
      if (isOnlyOwner) {
        forget();
        onRefused(ONLY_OWNER);
      }
      // The dialog cannot be closed while this runs, but Back leaves the page with it.
      tellRefusal(message, refusalId);
    }
  };

  return (
    <Modal
      open={organization !== null}
      onClose={handleClose}
      title="Leave this organization?"
      description={organization ? consequences(organization, next) : undefined}
      // No `w-full`: the dialog's own insets size it, and that would push it off a phone's screen.
      className="max-w-md"
      initialFocusRef={cancelRef}
    >
      {organization ? (
        <div className="flex flex-col gap-6">
          {refusal ? <ErrorMessage message={refusal} /> : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button ref={cancelRef} variant="ghost" onClick={handleClose} disabled={isLeaving}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              loading={isLeaving}
              onClick={() => void leave(organization)}
            >
              {isLeaving ? "Leaving…" : "Leave"}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
};

export default LeaveOrganizationDialog;
