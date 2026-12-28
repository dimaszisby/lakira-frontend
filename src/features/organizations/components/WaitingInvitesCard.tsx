"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { useWaitingInvites } from "@/features/organizations/hooks/invites.query";
import { ROLE_LABEL } from "@/features/organizations/roles";
import type { WaitingInvite } from "@/features/organizations/types";
import { handleApiError } from "@/services/api/handleApiError";
import { Button } from "@/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui/Card";
import { LoadError } from "@/ui/LoadError";
import { SkeletonLoader } from "@/ui/SkeletonLoader";
import { formatHuman } from "@/utils/date-io";

import type { InviteOutcome } from "./CancelInviteDialog";
import CancelInviteDialog from "./CancelInviteDialog";

/**
 * The invites that can still be accepted, with a way to cancel each (#424). Render it for an owner
 * or an admin only: the backend refuses the list to a member.
 */
const WaitingInvitesCard = () => {
  const {
    data: invites,
    isPending,
    isFetching,
    isFetchedAfterMount,
    error,
    refetch,
  } = useWaitingInvites();
  const [toCancel, setToCancel] = useState<WaitingInvite | null>(null);
  const [outcome, setOutcome] = useState<InviteOutcome | null>(null);
  const outcomeRef = useRef<HTMLParagraphElement>(null);

  const listError = useMemo(() => (error ? handleApiError(error).join(", ") : ""), [error]);
  // The error is cleared as soon as the list is tried again, and the button that was pressed must
  // not go away with it.
  const isTryingAgain = isPending && isFetchedAfterMount;

  // "Its link no longer works" may not stand over a new invite to the same address.
  const cancelled = outcome?.cancelled;
  const isInvitedAgain =
    invites?.some(
      ({ email, inviteId }) => email === cancelled?.email && inviteId !== cancelled.inviteId,
    ) ?? false;

  // The button that opened the dialog went away with its row, so the focus goes to what happened.
  useEffect(() => {
    if (outcome) outcomeRef.current?.focus();
  }, [outcome]);

  const openDialog = (invite: WaitingInvite) => {
    setOutcome(null);
    setToCancel(invite);
  };

  const handleGone = (next: InviteOutcome) => {
    setToCancel(null);
    setOutcome(next);
  };

  return (
    <Card variant="primary" size="md">
      <CardHeader>
        <CardTitle>Invites that wait</CardTitle>
        <CardDescription>People who were invited and haven&apos;t joined yet.</CardDescription>
      </CardHeader>

      <CardContent>
        {outcome && !isInvitedAgain ? (
          <p
            ref={outcomeRef}
            role="status"
            tabIndex={-1}
            className="break-words text-sm text-ink focus:outline-none"
          >
            {outcome.message}
          </p>
        ) : null}

        {isPending && !isTryingAgain ? (
          // As tall as the one line that says there is none.
          <SkeletonLoader count={1} label="Loading the invites that wait" itemClassName="h-5" />
        ) : null}

        {listError || isTryingAgain ? (
          <LoadError message={listError} onRetry={() => void refetch()} isRetrying={isFetching} />
        ) : null}

        {invites?.length === 0 ? (
          <p className="text-sm text-ink-secondary">No invite is waiting.</p>
        ) : null}

        {invites && invites.length > 0 ? (
          <ul role="list" className="divide-y divide-surface2">
            {invites.map((invite) => (
              <li
                key={invite.inviteId}
                className="flex flex-col items-start gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 max-w-full">
                  <p className="break-words text-sm font-medium text-ink">{invite.email}</p>
                  <p className="break-words text-sm text-ink-secondary">
                    {ROLE_LABEL[invite.role] ?? invite.role}, invited by {invite.invitedBy.username}
                  </p>
                  <p className="text-sm text-ink-secondary">
                    Expires {formatHuman(invite.expiresAt, { withTime: true })}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="shrink-0"
                  onClick={() => openDialog(invite)}
                >
                  Cancel invite<span className="sr-only"> to {invite.email}</span>
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>

      <CancelInviteDialog invite={toCancel} onClose={() => setToCancel(null)} onGone={handleGone} />
    </Card>
  );
};

export default WaitingInvitesCard;
