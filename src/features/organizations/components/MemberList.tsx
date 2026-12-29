"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { useOrganizationMembers } from "@/features/organizations/hooks/members.query";
import { ONLY_OWNER } from "@/features/organizations/membership-refusal";
import { ROLE_LABEL } from "@/features/organizations/roles";
import type { Member } from "@/features/organizations/types";
import { handleApiError } from "@/services/api/handleApiError";
import { Button } from "@/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui/Card";
import { LoadError } from "@/ui/LoadError";
import { SkeletonLoader } from "@/ui/SkeletonLoader";

import type { RoleTarget } from "./ChangeRoleDialog";
import ChangeRoleDialog from "./ChangeRoleDialog";
import RemoveMemberDialog from "./RemoveMemberDialog";

/** Every status but the usual one, which is not shown. */
const STATUS_LABEL: Record<string, string> = {
  invited: "Invited",
  removed: "Removed",
};

const LIST_CHANGED = "The list has changed meanwhile.";

const isActiveOwner = ({ role, status }: Member) => role === "owner" && status === "active";

type MemberListProps = {
  /** The signed-in user's id, once it is known. */
  ownUserId?: string;
  /** The user may change roles and remove people (ADR-0090). */
  canManage?: boolean;
  /** The two above are still loading. The list waits for them, so that no button moves it. */
  isRoleLoading?: boolean;
};

/** Who is in the organization, and what an owner can change about it (#426). */
const MemberList = ({ ownUserId, canManage = false, isRoleLoading = false }: MemberListProps) => {
  const { data, isPending, isFetching, isFetchedAfterMount, error, refetch } =
    useOrganizationMembers();
  const [roleTarget, setRoleTarget] = useState<RoleTarget | null>(null);
  const [toRemove, setToRemove] = useState<Member | null>(null);
  // An object, so that the same sentence twice still moves the focus twice.
  const [outcome, setOutcome] = useState<{ message: string } | null>(null);
  const outcomeRef = useRef<HTMLParagraphElement>(null);

  const listError = useMemo(() => (error ? handleApiError(error).join(", ") : ""), [error]);
  // The error is cleared as soon as the list is tried again, and the button that was pressed must
  // not go away with it.
  const isTryingAgain = isPending && isFetchedAfterMount;
  const members = isRoleLoading ? undefined : data?.members;
  const hasOneOwner = members?.filter(isActiveOwner).length === 1;

  const rightsOn = (member: Member) => {
    const isOwn = member.userId === ownUserId;
    const isOnlyOwner = Boolean(isOwn && hasOneOwner && isActiveOwner(member));
    const isManaged = Boolean(canManage && member.status === "active");
    return { isOwn, isOnlyOwner, isManaged };
  };

  // The button that opened the dialog can be gone by then, so the focus goes to what happened.
  useEffect(() => {
    if (outcome) outcomeRef.current?.focus();
  }, [outcome]);

  const handleDone = (message: string) => {
    setRoleTarget(null);
    setToRemove(null);
    setOutcome({ message });
  };

  /** The list can have changed behind the dialog, and the button the focus returns to with it. */
  const handleClose = (membershipId: string | undefined) => {
    setRoleTarget(null);
    setToRemove(null);
    const row = members?.find((member) => member.membershipId === membershipId);
    const rights = row && rightsOn(row);
    if (!rights?.isManaged || rights.isOnlyOwner) setOutcome({ message: LIST_CHANGED });
  };

  return (
    <Card variant="primary" size="md">
      <CardHeader>
        <CardTitle>Members</CardTitle>
        <CardDescription>Everyone with access to this organization.</CardDescription>
      </CardHeader>

      <CardContent>
        {outcome ? (
          <p
            ref={outcomeRef}
            role="status"
            tabIndex={-1}
            className="break-words text-sm text-ink focus:outline-none"
          >
            {outcome.message}
          </p>
        ) : null}

        {!members && !listError && !isTryingAgain ? (
          // As tall as the row of one member.
          <SkeletonLoader count={1} label="Loading the members" itemClassName="h-[3.75rem]" />
        ) : null}

        {listError || isTryingAgain ? (
          <LoadError message={listError} onRetry={() => void refetch()} isRetrying={isFetching} />
        ) : null}

        {members?.length === 0 ? <p className="text-body2">No members yet.</p> : null}

        {members && members.length > 0 ? (
          <ul role="list" className="divide-y divide-surface2">
            {members.map((member) => {
              const { isOwn, isOnlyOwner, isManaged } = rightsOn(member);
              return (
                <MemberRow
                  key={member.membershipId}
                  member={member}
                  isOwn={isOwn}
                  isOnlyOwner={isOnlyOwner}
                  canManage={isManaged}
                  onChangeRole={() => {
                    setOutcome(null);
                    setRoleTarget({ member, isOwn });
                  }}
                  onRemove={() => {
                    setOutcome(null);
                    setToRemove(member);
                  }}
                />
              );
            })}
          </ul>
        ) : null}
      </CardContent>

      <ChangeRoleDialog
        target={roleTarget}
        onClose={() => handleClose(roleTarget?.member.membershipId)}
        onDone={handleDone}
      />
      <RemoveMemberDialog
        member={toRemove}
        onClose={() => handleClose(toRemove?.membershipId)}
        onDone={handleDone}
      />
    </Card>
  );
};

export default MemberList;

type MemberRowProps = {
  member: Member;
  isOwn: boolean;
  isOnlyOwner: boolean;
  canManage: boolean;
  onChangeRole: () => void;
  onRemove: () => void;
};

const MemberRow = ({
  member,
  isOwn,
  isOnlyOwner,
  canManage,
  onChangeRole,
  onRemove,
}: MemberRowProps) => {
  const { username, email, role, status } = member;
  const statusLabel = status === "active" ? "" : (STATUS_LABEL[status] ?? status);

  return (
    <li className="flex flex-col items-start gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      {/* A long name or address has no place to break: anywhere will do on a narrow phone. */}
      <div className="min-w-0 max-w-full [overflow-wrap:anywhere]">
        <p className="text-sm font-medium text-ink">
          {username}
          {isOwn ? (
            <span className="ml-2 inline-block rounded-full border border-border px-2 text-ink-secondary">
              You
            </span>
          ) : null}
        </p>
        <p className="text-sm text-ink-secondary">{email}</p>
        <p className="text-sm text-ink-secondary">
          {ROLE_LABEL[role] ?? role}
          {statusLabel ? `, ${statusLabel.toLowerCase()}` : null}
        </p>
        {canManage && isOnlyOwner ? (
          <p className="mt-2 text-sm text-ink-secondary">{ONLY_OWNER}</p>
        ) : null}
      </div>
      {canManage && !isOnlyOwner ? (
        <div className="flex shrink-0 flex-wrap gap-3">
          <Button
            variant="secondary"
            size="sm"
            aria-label={isOwn ? "Change role: you" : `Change role: ${username}`}
            onClick={onChangeRole}
          >
            Change role
          </Button>
          {isOwn ? null : (
            <Button
              variant="secondary"
              size="sm"
              aria-label={`Remove: ${username}`}
              onClick={onRemove}
            >
              Remove
            </Button>
          )}
        </div>
      ) : null}
    </li>
  );
};
