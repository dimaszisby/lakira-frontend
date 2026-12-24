"use client";

import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { Session } from "@/features/auth/api";
import { describeBrowser } from "@/features/auth/browser-name";
import { useSessionsQuery } from "@/features/auth/hooks/sessions.query";
import { handleApiError } from "@/services/api/handleApiError";
import { Button } from "@/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui/Card";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { SkeletonLoader } from "@/ui/SkeletonLoader";
import { formatHuman } from "@/utils/date-io";

import type { EndSessionTarget } from "./EndSessionDialog";
import EndSessionDialog from "./EndSessionDialog";

type SessionsCardProps = {
  /** The sign-out control. It comes from the `app` layer, which a feature may not import. */
  signOut: ReactNode;
};

const formatMoment = (iso: string) => formatHuman(iso, { withTime: true });

/**
 * Where the user is signed in, with a way to end each session but their own, or all the others at
 * once (#334). Their own is ended by signing out, which also clears its cookies.
 *
 * This device's row is always there and always first, whatever the list does: below `lg` it is the
 * only place to sign out (kit `mobile-sign-out`, D-01).
 */
const SessionsCard = ({ signOut }: SessionsCardProps) => {
  const { data: sessions, isPending, isFetching, error, refetch } = useSessionsQuery();
  const [target, setTarget] = useState<EndSessionTarget | null>(null);
  // An object, so that the same sentence twice still moves the focus twice.
  const [outcome, setOutcome] = useState<{ message: string } | null>(null);
  const outcomeRef = useRef<HTMLParagraphElement>(null);

  const listError = useMemo(() => (error ? handleApiError(error).join(", ") : ""), [error]);
  const own = sessions?.find((session) => session.isCurrent);
  const others = sessions?.filter((session) => !session.isCurrent) ?? [];

  // The button that opened the dialog went away with its row, so the focus goes to what happened.
  useEffect(() => {
    if (outcome) outcomeRef.current?.focus();
  }, [outcome]);

  const openDialog = (next: EndSessionTarget) => {
    setOutcome(null);
    setTarget(next);
  };

  const handleEnded = (message: string) => {
    setTarget(null);
    setOutcome({ message });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Where you&apos;re signed in</CardTitle>
        <CardDescription>
          If you don&apos;t recognize one, end it and change your password.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {outcome ? (
          <p
            ref={outcomeRef}
            role="status"
            tabIndex={-1}
            className="text-sm text-ink focus:outline-none"
          >
            {outcome.message}
          </p>
        ) : null}

        <ul role="list" className="divide-y divide-surface2">
          <SessionRow session={own} isOwn action={signOut} />
          {others.map((session) => {
            const browser = describeBrowser(session.userAgent).name;
            return (
              <SessionRow
                key={session.id}
                session={session}
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    // Two sessions can share a browser, so the name says which one this ends.
                    aria-label={`End session: ${browser}, signed in ${formatMoment(session.startedAt)}, last used ${formatMoment(session.lastUsedAt)}`}
                    onClick={() => openDialog({ kind: "one", id: session.id, browser })}
                  >
                    End session
                  </Button>
                }
              />
            );
          })}
        </ul>

        {isPending ? <SkeletonLoader count={2} label="Loading your other sessions" /> : null}

        {listError ? (
          <div className="flex flex-col items-start gap-3">
            <ErrorMessage message={listError} />
            <Button
              variant="secondary"
              onClick={() => {
                void refetch();
              }}
              disabled={isFetching}
            >
              {isFetching ? "Refreshing…" : "Try again"}
            </Button>
          </div>
        ) : null}

        {sessions && others.length === 0 ? (
          <p className="text-sm text-ink-secondary">You&apos;re not signed in anywhere else.</p>
        ) : null}

        {others.length > 0 ? (
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => openDialog({ kind: "others" })}>
              End all other sessions
            </Button>
          </div>
        ) : null}
      </CardContent>

      <EndSessionDialog target={target} onClose={() => setTarget(null)} onEnded={handleEnded} />
    </Card>
  );
};

export default SessionsCard;

type SessionRowProps = {
  /** Missing for this device while the list loads, or when it cannot be loaded. */
  session: Session | undefined;
  isOwn?: boolean;
  action: ReactNode;
};

const THIS_DEVICE = "This device";

const SessionRow = ({ session, isOwn = false, action }: SessionRowProps) => {
  const browser = session ? describeBrowser(session.userAgent) : null;

  return (
    <li className="flex flex-col items-start gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 max-w-full">
        <p className="text-sm font-medium text-ink">
          {browser?.name ?? THIS_DEVICE}
          {isOwn && browser ? (
            <span className="ml-2 inline-block rounded-full border border-border px-2 text-ink-secondary">
              {THIS_DEVICE}
            </span>
          ) : null}
        </p>
        {/* The client wrote this text, so it is shown as text and kept to three lines. */}
        {browser?.detail ? (
          <p className="line-clamp-3 break-words text-sm text-ink-secondary">{browser.detail}</p>
        ) : null}
        {session ? (
          <>
            <p className="text-sm text-ink-secondary">
              Signed in {formatMoment(session.startedAt)}
            </p>
            <p className="text-sm text-ink-secondary">
              Last used {formatMoment(session.lastUsedAt)}
            </p>
          </>
        ) : null}
      </div>
      <div className="shrink-0">{action}</div>
    </li>
  );
};
