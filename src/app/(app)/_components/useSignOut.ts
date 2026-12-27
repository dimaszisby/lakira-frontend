"use client";

import { useCallback, useRef } from "react";

import { useLogoutUserMutation } from "@/features/auth/hooks/logout.mutation";
import { hardNavigate } from "@/lib/hard-navigate";
import { authRoutes } from "@/lib/routes";
import { closeError, showError } from "@/lib/show-error";

/**
 * Signing out, wired once for the two places that offer it: the desktop sidebar, through
 * `AppShell`, and the account page, which is where a phone user signs out (kit `mobile-sign-out`,
 * D-01). Both render `SignOutControl` with what this returns.
 *
 * `Layout`, `Sidebar` and `SignOutControl` are `components` files and may not import a feature, so
 * the mutation lives here, in the `app` layer (kit `unquarantine-layout-files`, D-02).
 */
export const useSignOut = () => {
  /** The message about the last try that failed, for the next try to close. */
  const failure = useRef("");

  // The feature hook, not a second inline mutation. The one this replaced
  // posted to the backend through the proxy and cleared nothing on this origin,
  // so "Logged out successfully" was followed by `/login` redirecting back to
  // the dashboard on a cookie that had never been removed.
  //
  // Success leaves with a full document load, as an organisation switch does
  // (ADR-0020): `router.push` kept the App Router's cached pages and every other
  // client cache in memory for the next person at the browser (S-19). The load
  // drops the toast as well, so the login page shows it (`LoginForm`).
  //
  // One residue, accepted: a page still mounted between the cache clear and the
  // new document may refetch its query once, which the proxy answers 401 with no
  // session and no backend call. Back cannot show the page left behind:
  // `AppShell` reloads one restored from the back-forward cache (#286, ADR-0065).
  const { logoutUser, isPending } = useLogoutUserMutation(
    () => {
      hardNavigate(authRoutes.signedOut());
    },
    (error) => {
      console.error("Logout failed:", error);
      failure.current = showError("Logout failed. Please try again.");
    },
  );

  // `onClick` may not be async — see `no-misused-promises` in
  // `.claude/rules/code-style.md`. The rejection is swallowed here rather than
  // left floating: `onError` above is what reports a failure to the user, and
  // an uncaught `mutateAsync` rejection would surface as an unhandled promise.
  const signOut = useCallback(() => {
    if (failure.current) closeError(failure.current);
    logoutUser().catch(() => undefined);
  }, [logoutUser]);

  return { signOut, isSigningOut: isPending };
};
