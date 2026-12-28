"use client";

import { useMemo } from "react";

import { useMyOrganizations } from "@/features/organizations/hooks/my-organizations.query";
import { useSwitchOrganizationMutation } from "@/features/organizations/hooks/switch-organization.mutation";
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

const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

/** As tall as the row of one organization, so the cards below stay where they are (#394). */
const ROW_HEIGHT = "h-[4.25rem]";

const toMessage = (error: Error | null) => (error ? handleApiError(error).join(", ") : "");

/**
 * The organizations the signed-in user belongs to, with a switch to each one
 * they are not currently acting in.
 *
 * A successful switch reloads the page into `/dashboard`, so this component
 * never renders the "after" state; see `useSwitchOrganizationMutation`.
 */
const OrganizationSwitcher = () => {
  const { data, isPending, isFetching, isFetchedAfterMount, error, refetch } = useMyOrganizations();
  const switchOrganization = useSwitchOrganizationMutation();
  const tellRefusal = useTellRefusal();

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
    try {
      await switchOrganization.mutateAsync(organizationId);
    } catch (failure) {
      tellRefusal(
        refusalMessage(failure, { what: `The switch to "${name}"`, done: "made" }),
        refusalId,
      );
    }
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
    </Card>
  );
};

export default OrganizationSwitcher;
