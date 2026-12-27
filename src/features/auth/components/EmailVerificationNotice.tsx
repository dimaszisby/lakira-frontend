"use client";

import { EnvelopeSimple, X } from "@phosphor-icons/react";
import { useAtom } from "jotai";
import { useEffect, useMemo, useRef } from "react";

import { useAuthProfileQuery } from "@/features/auth/hooks/profile.query";
import { useResendVerificationMutation } from "@/features/auth/hooks/resend-verification.mutation";
import { emailNoticeDismissedAtom } from "@/features/auth/state";
import { useMainFocusOnUnmount } from "@/hooks/useMainFocusOnUnmount";
import { useTellRefusal } from "@/hooks/useTellRefusal";
import { cn } from "@/lib/cn";
import { closeError } from "@/lib/show-error";
import { handleApiError } from "@/services/api/handleApiError";
import { refusalMessage } from "@/services/api/refusalMessage";
import { Button } from "@/ui/Button";
import { ErrorMessage } from "@/ui/ErrorMessage";

type Props = {
  /** Offers a close button. The notice then stays away until the app is loaded again. */
  dismissible?: boolean;
};

/**
 * Asks an unverified user to confirm their address, and offers a new link.
 *
 * It names the one thing the backend locks until then: inviting people, which it answers with 403
 * (lakira-backend ADR-0101). When it locks something else, this text has to say so.
 *
 * Shows nothing while the profile loads, when it cannot be loaded, and once the address is
 * confirmed. So a page that shows it above other content loads the profile on the server, as the
 * dashboard does, or the notice pushes that content down when it arrives (#372).
 */
const EmailVerificationNotice = ({ dismissible = false }: Props) => {
  const { data: profile } = useAuthProfileQuery();
  const [isDismissed, setIsDismissed] = useAtom(emailNoticeDismissedAtom);
  const isShown = profile && !profile.emailVerifiedAt && !(dismissible && isDismissed);

  return (
    // Mounted from the first render, so the notice is announced when it appears in it. It has no
    // size while it is empty; the margin is the notice's own.
    <div role="status">
      {isShown ? (
        <Notice
          email={profile.email}
          onDismiss={dismissible ? () => setIsDismissed(true) : undefined}
        />
      ) : null}
    </div>
  );
};

export default EmailVerificationNotice;

/**
 * The emailed link usually opens in another tab, where confirming changes nothing in this one. So
 * while the notice shows, the profile counts as fresh for a second only, and coming back to this
 * tab asks for it again. The second keeps mounting from repeating the request that led here.
 */
const PROFILE_STALE_MS = 1_000;

/** The message about a refusal, for someone who has left the page. */
const REFUSAL_ID = "resend-verification";

const TEXT = "text-body2 text-status-info-emphasis";

const Notice = ({ email, onDismiss }: { email: string; onDismiss?: () => void }) => {
  useAuthProfileQuery({ staleTime: PROFILE_STALE_MS });
  const { mutateAsync, isPending, isSuccess, error } = useResendVerificationMutation();
  const tellRefusal = useTellRefusal();
  const serverErrorMsg = useMemo(() => (error ? handleApiError(error).join(", ") : ""), [error]);

  const sendLink = async () => {
    closeError(REFUSAL_ID);
    try {
      await mutateAsync();
    } catch (failure) {
      const what = "The link to confirm your email address";
      tellRefusal(refusalMessage(failure, { what, done: "sent" }), REFUSAL_ID);
    }
  };

  const noticeRef = useRef<HTMLDivElement>(null);
  useMainFocusOnUnmount(noticeRef);

  // The button that was pressed is gone once the link is sent. Take over its focus, unless the
  // user has moved on.
  const sentRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (isSuccess && document.activeElement === document.body) sentRef.current?.focus();
  }, [isSuccess]);

  return (
    // status-info-bg stays a light tint in both themes, so the text takes the emphasis colour,
    // which is dark in both. Each `p` sets it: the base style colours every `p`, so it does not
    // inherit this element's colour.
    <div
      ref={noticeRef}
      className="mt-4 flex items-start gap-3 rounded-xl border border-status-info bg-status-info-bg p-3 text-status-info-emphasis"
    >
      <EnvelopeSimple aria-hidden="true" className="mt-0.5 shrink-0" size={18} />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <p className={cn(TEXT, "font-semibold")}>Confirm your email address</p>
        <p className={cn(TEXT, "max-w-full break-words")}>
          We sent a link to {email}. Until you open it, you can&apos;t invite people to your
          organization. Everything else works.
        </p>
        {serverErrorMsg ? (
          // The emphasis red for the same reason; the message's own is light in the dark theme.
          <ErrorMessage message={serverErrorMsg} className="text-status-error-emphasis" />
        ) : null}
        {isSuccess ? (
          <p ref={sentRef} tabIndex={-1} className={cn(TEXT, "focus:outline-none")}>
            Sent. Give it a minute or two, and check your spam folder if it does not arrive.
          </p>
        ) : (
          <Button variant="secondary" size="sm" loading={isPending} onClick={() => void sendLink()}>
            {isPending ? "Sending…" : "Send a new link"}
          </Button>
        )}
      </div>
      {onDismiss ? (
        <Button variant="tertiary" size="sm" onClick={onDismiss} aria-label="Dismiss notice">
          <X aria-hidden="true" size={16} />
        </Button>
      ) : null}
    </div>
  );
};
