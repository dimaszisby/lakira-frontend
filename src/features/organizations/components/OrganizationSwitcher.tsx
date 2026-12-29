"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { useMyOrganizations } from "@/features/organizations/hooks/my-organizations.query";
import { useSwitchOrganizationMutation } from "@/features/organizations/hooks/switch-organization.mutation";
import { LIST_CHANGED, ONLY_OWNER } from "@/features/organizations/membership-refusal";
import { ROLE_LABEL } from "@/features/organizations/roles";
import type { UserOrganization } from "@/features/organizations/types";
import { useTellRefusal } from "@/hooks/useTellRefusal";
import { closeError } from "@/lib/show-error";
import { handleApiError } from "@/services/api/handleApiError";
import { refusalMessage } from "@/services/api/refusalMessage";
import { Button } from "@/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui/Card";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { LoadError } from "@/ui/LoadError";
import { SkeletonLoader } from "@/ui/SkeletonLoader";

import LeaveOrganizationDialog from "./LeaveOrganizationDialog";

/** As tall as the row of one organization, so the cards below stay where they are (#394). */
const ROW_HEIGHT = "h-[4.25rem]";

const toMessage = (error: Error | null) => (error ? handleApiError(error).join(", ") : "");

type OrganizationSwitcherProps = {
  /** The user may leave the organization that is open (#428). */
  canLeave?: boolean;
  /** Why they may not, as far as the page knows. */
  isOnlyOwner?: boolean;
};

/**
 * The organizations the signed-in user belongs to, with a switch to each one
 * they are not currently acting in, and the way out of the one they are.
 *
 * A successful switch or leave reloads the page into `/dashboard`, so this component
 * never renders the "after" state; see `useSwitchOrganizationMutation`.
 */
const OrganizationSwitcher = ({
  canLeave = false,
  isOnlyOwner = false,
}: OrganizationSwitcherProps) => {
  const { data, isPending, isFetching, isFetchedAfterMount, error, refetch } = useMyOrganizations();
  const switchOrganization = useSwitchOrganizationMutation();
  const tellRefusal = useTellRefusal();
  const [toLeave, setToLeave] = useState<UserOrganization | null>(null);
  // An object, so that the same sentence twice still moves the focus twice.
  const [outcome, setOutcome] = useState<{ message: string } | null>(null);
  const outcomeRef = useRef<HTMLParagraphElement>(null);

  // The sentence says why there is no button, so it goes when the button comes back.
  const [couldLeave, setCouldLeave] = useState(canLeave);
  if (couldLeave !== canLeave) {
    setCouldLeave(canLeave);
    if (canLeave) setOutcome(null);
  }

  // The button that opened the dialog can be gone by then, so the focus goes to what happened.
  useEffect(() => {
    if (outcome) outcomeRef.current?.focus();
  }, [outcome]);

  const listError = useMemo(() => toMessage(error), [error]);
  // The error is cleared as soon as the list is tried again, and the button that was pressed must
  // not go away with it.
  const isTryingAgain = isPending && isFetchedAfterMount;
  const switchError = useMemo(
    () => toMessage(switchOrganization.error),
    [switchOrganization.error],
  );

  const switchTo = async ({ organizationId, name }: UserOrganization) => {
    const refusalId = `switch-to-${organizationId}`;
    closeError(refusalId);
    setOutcome(null);
    try {
      await switchOrganization.mutateAsync(organizationId);
    } catch (failure) {
      tellRefusal(
        refusalMessage(failure, { what: `The switch to "${name}"`, done: "made" }),
        refusalId,
      );
    }
  };

  const askToLeave = (organization: UserOrganization) => {
    // Only what the latest action came to is shown.
    switchOrganization.reset();
    setOutcome(null);
    setToLeave(organization);
  };

  const closeLeave = () => {
    setToLeave(null);
    if (!canLeave) setOutcome({ message: isOnlyOwner ? ONLY_OWNER : LIST_CHANGED });
  };

  const organizations = data?.organizations ?? [];
  // Success counts too: the mutation settles before the page unloads, and the
  // buttons must not come back to life in that gap (AC-8).
  const isSwitching = switchOrganization.isPending || switchOrganization.isSuccess;
  const switchingTo = isSwitching ? switchOrganization.variables : undefined;
  const description = !data
    ? "The organizations you belong to."
    : organizations.length === 1
      ? "You belong to one organization."
      : "Switch to another organization you belong to.";

  return (
    <Card variant="primary" size="md">
      <CardHeader>
        <CardTitle>Your organizations</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>

      <CardContent>
        {outcome ? (
          <p
            ref={outcomeRef}
            role="status"
            tabIndex={-1}
            className="mb-2 text-sm text-ink focus:outline-none"
          >
            {outcome.message}
          </p>
        ) : null}

        {switchError ? <ErrorMessage message={switchError} className="mb-2" /> : null}

        {isPending && !isTryingAgain ? (
          <SkeletonLoader count={1} label="Loading your organizations" itemClassName={ROW_HEIGHT} />
        ) : null}

        {listError || isTryingAgain ? (
          <LoadError message={listError} onRetry={() => void refetch()} isRetrying={isFetching} />
        ) : null}

        {organizations.length > 0 ? (
          // role="list" is not redundant: Tailwind's preflight removes list styling,
          // and Safari + VoiceOver then drop list semantics. See accessibility.md.
          <ul role="list" className="flex flex-col divide-y divide-surface2">
            {organizations.map((organization) => (
              <li
                key={organization.organizationId}
                className="flex items-center justify-between gap-4 py-3"
              >
                <div className="min-w-0">
                  <span className="block truncate font-medium text-ink">{organization.name}</span>
                  <span className="block text-sm text-ink-secondary">
                    {ROLE_LABEL[organization.role] ?? organization.role}
                    {organization.isCurrent ? " · Current" : null}
                  </span>
                </div>

                {organization.isCurrent && canLeave ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isSwitching}
                    onClick={() => askToLeave(organization)}
                  >
                    Leave<span className="sr-only"> {organization.name}</span>
                  </Button>
                ) : null}

                {organization.isCurrent ? null : (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={switchingTo === organization.organizationId}
                    // Not the one that was pressed: it has the focus.
                    disabled={isSwitching ? switchingTo !== organization.organizationId : false}
                    onClick={() => void switchTo(organization)}
                  >
                    Switch<span className="sr-only"> to {organization.name}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>

      <LeaveOrganizationDialog
        organization={toLeave}
        // Oldest first, as the backend chooses it.
        next={organizations.find(
          ({ organizationId }) => organizationId !== toLeave?.organizationId,
        )}
        onClose={closeLeave}
        onRefused={(message) => {
          setToLeave(null);
          setOutcome({ message });
        }}
      />
    </Card>
  );
};

export default OrganizationSwitcher;
