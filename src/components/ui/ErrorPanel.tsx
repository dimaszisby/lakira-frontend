"use client";

import type { ReactNode } from "react";
import { useRef } from "react";

import { useMainFocusOnUnmount } from "@/hooks/useMainFocusOnUnmount";
import { cn } from "@/lib/cn";

import { Button } from "./Button";

export type ErrorPanelProps = {
  title: string;
  /** For the user: `handleApiError(error)` or fixed copy, never an error's own `message`. */
  message: string;
  onRetry: () => void;
  /** One below the heading the panel sits under. */
  headingLevel?: 1 | 2 | 3;
  /** Shown under the message, such as a reference to quote. */
  children?: ReactNode;
  /** Width and spacing are the caller's: the panel fills whatever it is put in. */
  className?: string;
};

/**
 * Stands where content would be when that content could not be loaded, and offers to try again.
 *
 * An `error.tsx` renders `RouteErrorPanel` instead, which also reports the error.
 */
export const ErrorPanel = ({
  title,
  message,
  onRetry,
  headingLevel = 2,
  children,
  className,
}: ErrorPanelProps) => {
  const sectionRef = useRef<HTMLElement>(null);

  // Trying again unmounts the panel with focus on its button.
  useMainFocusOnUnmount(sectionRef);

  const Heading = `h${headingLevel}` as const;

  return (
    <section
      ref={sectionRef}
      role="alert"
      className={cn("rounded-xl border border-status-error bg-surface p-8 text-center", className)}
    >
      <Heading className="text-2xl font-semibold text-ink-error">{title}</Heading>
      <p className="mt-2 text-sm text-ink-secondary">{message}</p>
      {children}
      <div className="mt-6 flex justify-center">
        <Button type="button" variant="secondary" onClick={() => onRetry()}>
          Try again
        </Button>
      </div>
    </section>
  );
};
