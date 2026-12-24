"use client";

import { useEffect } from "react";

import { reportClientError } from "@/lib/monitoring/report-client-error";

import { ErrorPanel } from "./ErrorPanel";

export type RouteErrorPanelProps = {
  /** What Next hands an `error.tsx`. Its `message` is never shown; see below. */
  error: Error & { digest?: string };
  /** Next's `retry`: fetches and renders the segment again. Not `reset`, which only clears. */
  retry: () => void;
  title: string;
  /** 1 where the panel replaces the whole page; 2 where it sits below content that stays. */
  headingLevel?: 1 | 2;
  /** Width and spacing are the route's: the panel fills whatever it is put in. */
  className?: string;
};

/**
 * The fallback every `error.tsx` renders, so that all of them say the same thing the same way.
 *
 * The error's message is not for the user. From a Server Component it is a generic sentence in
 * production and the real text is in `digest`'s server log line; from a Client Component it is
 * whatever the code threw, which can hold an address, a URL or a query. So the copy is fixed and
 * the digest, when there is one, is the reference a user can quote.
 */
export const RouteErrorPanel = ({
  error,
  retry,
  title,
  headingLevel = 1,
  className,
}: RouteErrorPanelProps) => {
  useEffect(() => {
    console.error(`${title}:`, error);
    reportClientError(error, "boundary");
  }, [error, title]);

  return (
    <ErrorPanel
      title={title}
      message="Something went wrong on our side. Trying again often resolves it."
      onRetry={retry}
      headingLevel={headingLevel}
      className={className}
    >
      {error.digest ? (
        <p className="mt-2 text-sm text-ink-secondary">
          Reference: <code>{error.digest}</code>
        </p>
      ) : null}
    </ErrorPanel>
  );
};
