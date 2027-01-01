"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { useConfirmEmailChangeMutation } from "@/features/auth/hooks/confirm-email-change.mutation";
import { useSpendTokenOnce } from "@/features/auth/useSpendTokenOnce";
import { useMainFocusOnUnmount } from "@/hooks/useMainFocusOnUnmount";
import { authRoutes } from "@/lib/routes";
import { handleApiError } from "@/services/api/handleApiError";
import { normalizeApiError } from "@/services/api/normalizeApiError";
import { Button } from "@/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui/Card";
import { ErrorMessage } from "@/ui/ErrorMessage";

type Props = {
  /** Token from the link sent to the new address. */
  token: string;
  /** Whether this browser holds a session: it decides where the panel leads (ADR-0074). */
  hasSession: boolean;
};

const BAD_REQUEST = 400;
const CONFLICT = 409;

/** Completes an email change as soon as the emailed link opens, signed in or not (#418). */
const ConfirmEmailChangePanel = ({ token, hasSession }: Props) => {
  const { mutate, isSuccess, error } = useConfirmEmailChangeMutation();
  const [isTryingAgain, setIsTryingAgain] = useState(false);
  useSpendTokenOnce(token, mutate);

  const next = hasSession
    ? { href: authRoutes.account(), label: "Go to your account" }
    : { href: authRoutes.login(), label: "Go to login" };
  const askAgain = hasSession
    ? "Your account page shows your address, and can send a new link."
    : "Sign in to see your address or to ask for a new link.";

  const status = error ? normalizeApiError(error).status : undefined;
  const isRefused = status === BAD_REQUEST || status === CONFLICT;
  const isDone = !token || isSuccess || isRefused;

  const text = !token
    ? {
        title: "This link is not valid",
        description: `The link to confirm your new address is missing its token. ${askAgain}`,
      }
    : isSuccess
      ? {
          title: "Email address changed",
          description: "Sign in with your new address from now on.",
        }
      : status === CONFLICT
        ? {
            title: "This address is taken",
            description: "Another account uses it now, so your address has not changed.",
          }
        : status === BAD_REQUEST
          ? {
              title: "This link no longer works",
              description: `It may have been used already, replaced by a newer one, or expired. A new password cancels it too. ${askAgain}`,
            }
          : error
            ? {
                title: "Your new address is not confirmed yet",
                description: "The link may still work.",
              }
            : {
                title: "Changing your email address…",
                description: "This only takes a moment.",
              };

  return (
    <Card variant="primary" size="md" className="mx-auto w-full max-w-md">
      {/* The page is open already when the answer comes, so it is read out. */}
      <CardHeader className="text-center" aria-live="polite">
        <CardTitle as="h1">{text.title}</CardTitle>
        <CardDescription>{text.description}</CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col items-center gap-4">
        {/* Stays while it is tried again, so that the button keeps the focus. */}
        {!isDone && (error || isTryingAgain) ? (
          <TryAgain
            message={error ? handleApiError(error).join(", ") : undefined}
            onTryAgain={() => {
              setIsTryingAgain(true);
              mutate(token);
            }}
            isTrying={!error}
          />
        ) : null}

        {isDone || error ? (
          <Link href={next.href} aria-label={next.label}>
            <Button variant={isSuccess || !token ? "primary" : "secondary"}>{next.label}</Button>
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
};

export default ConfirmEmailChangePanel;

type TryAgainProps = { message?: string; onTryAgain: () => void; isTrying: boolean };

const TryAgain = ({ message, onTryAgain, isTrying }: TryAgainProps) => {
  const ref = useRef<HTMLDivElement>(null);
  // When it works, this goes away with the focus on its button.
  useMainFocusOnUnmount(ref);

  return (
    <div ref={ref} className="flex flex-col items-center gap-4">
      {message ? <ErrorMessage message={message} /> : null}
      <Button variant="primary" loading={isTrying} onClick={onTryAgain}>
        {isTrying ? "Trying again…" : "Try again"}
      </Button>
    </div>
  );
};
