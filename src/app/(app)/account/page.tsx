"use client";

import { useMemo } from "react";

import SignOutControl from "@/components/layout/SignOutControl";
import { APP_NAME } from "@/constants/app";
import ChangeEmailForm from "@/features/auth/components/ChangeEmailForm";
import ChangePasswordForm from "@/features/auth/components/ChangePasswordForm";
import EmailVerificationNotice from "@/features/auth/components/EmailVerificationNotice";
import SessionsCard from "@/features/auth/components/SessionsCard";
import { useAuthProfileQuery } from "@/features/auth/hooks/profile.query";
import { handleApiError } from "@/services/api/handleApiError";
import { Button } from "@/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui/Card";
import { LoadError } from "@/ui/LoadError";
import { ThemeSwitcher } from "@/ui/ThemeSwitcher";

import { useSignOut } from "../_components/useSignOut";

const AccountPage = () => {
  const { data, isLoading, isFetching, isFetchedAfterMount, isError, error, refetch } =
    useAuthProfileQuery();
  const { signOut, isSigningOut } = useSignOut();

  const profileError = useMemo(
    () => (isError ? handleApiError(error).join(", ") : undefined),
    [error, isError],
  );

  // Only the first time. When it is tried again, the button that was pressed must not go away.
  if (isLoading && !isFetchedAfterMount) {
    return (
      <section className="flex min-h-[50vh] items-center justify-center">
        <p className="text-base text-ink-secondary" aria-live="polite">
          Loading your account&hellip;
        </p>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="mx-auto max-w-xl">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>We were unable to load your profile information.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <LoadError
              message={profileError}
              onRetry={() => void refetch()}
              isRetrying={isFetching}
            />
            {/* A failing profile can mean a failing session: signing out must still be possible
                below `lg`, where this page is the only place to do it (kit `mobile-sign-out`). */}
            <SignOutControl onSignOut={signOut} isSigningOut={isSigningOut} className="w-auto" />
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <header>
          <h1 className="text-3xl font-semibold text-ink">Account</h1>
          <p className="text-sm text-ink-secondary">
            View your profile details and manage your account visibility.
          </p>
        </header>
        <EmailVerificationNotice />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>
            Basic account information pulled from your {APP_NAME} account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="divide-y divide-surface2 text-sm">
            <ProfileRow label="Username" value={data.username} />
            <ProfileRow label="Email" value={data.email} />
            <ProfileRow
              label="Profile Visibility"
              value={data.isPublicProfile ? "Public" : "Private"}
            />
          </dl>

          <div className="mt-6 flex justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                void refetch();
              }}
              loading={isFetching}
            >
              {isFetching ? "Refreshing…" : "Refresh profile"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>
            Choose how {APP_NAME} looks. The choice is remembered on this device.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ThemeSwitcher />
        </CardContent>
      </Card>

      <ChangeEmailForm currentEmail={data.email} />

      <ChangePasswordForm />

      {/* Below `lg` this is the only way to sign out; the bottom bar's Account tab leads here
          (kit `mobile-sign-out`, D-01). On desktop the sidebar has the same control. */}
      <SessionsCard
        signOut={
          // Stacked under its row on a phone, where its own padding would indent it.
          <SignOutControl
            onSignOut={signOut}
            isSigningOut={isSigningOut}
            className="-ml-4 w-auto sm:ml-0"
          />
        }
      />
    </section>
  );
};

export default AccountPage;

// A long value wraps. Side by side with the label it kept its full width, and ran off a narrow
// phone (#349).
const ProfileRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-center justify-between gap-4 py-3">
    <dt className="shrink-0 text-ink-secondary">{label}</dt>
    <dd className="min-w-0 break-words text-right font-medium text-ink">{value}</dd>
  </div>
);
