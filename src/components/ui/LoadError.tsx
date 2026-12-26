"use client";

import { useRef } from "react";

import { useMainFocusOnUnmount } from "@/hooks/useMainFocusOnUnmount";

import { Button } from "./Button";
import { ErrorMessage } from "./ErrorMessage";

export type LoadErrorProps = {
  /** For the user: `handleApiError(error)` or fixed copy, never an error's own `message`. */
  message?: string;
  onRetry: () => void;
  isRetrying: boolean;
};

/**
 * Stands in a card where its content would be when that could not be loaded, and offers to try
 * again. `ErrorPanel` does the same for a whole list or page.
 *
 * Keep it on the page until the content has loaded, also while it is tried again, so that a second
 * failure leaves the focus on the button. When it goes away it hands the focus to `main`.
 */
export const LoadError = ({ message, onRetry, isRetrying }: LoadErrorProps) => {
  const ref = useRef<HTMLDivElement>(null);

  // Trying again, when it works, unmounts this with the focus on its button.
  useMainFocusOnUnmount(ref);

  return (
    <div ref={ref} className="flex flex-col items-start gap-3">
      {message ? <ErrorMessage message={message} /> : null}
      <Button variant="secondary" loading={isRetrying} onClick={onRetry}>
        {isRetrying ? "Refreshing…" : "Try again"}
      </Button>
    </div>
  );
};
