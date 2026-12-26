"use client";

import type { ReactNode } from "react";
import { useEffect, useRef } from "react";

import { Button } from "./Button";
import { ErrorMessage } from "./ErrorMessage";

export type LoadMoreProps = {
  /** The rows: a `ul`, a `tbody`, or both when CSS shows one of them. */
  children: ReactNode;
  /** What the rows are, in the plural, such as "metrics". */
  items: string;
  /** How many rows there are now. */
  count: number;
  hasMore: boolean;
  isLoading: boolean;
  /** Whether the last attempt to load more failed. */
  isError: boolean;
  onLoadMore: () => void;
};

/** Focuses a row by what opens it: the row itself in a table, its first button on a card. */
const focusRow = (rows: HTMLElement | null, index: number) => {
  for (const list of rows?.querySelectorAll("ul, tbody") ?? []) {
    const row = list.children[index];
    const target = row?.matches("[tabindex]") ? row : row?.querySelector("button");
    if (!(target instanceof HTMLElement)) continue;
    target.focus();
    // A hidden list doesn't take the focus, so the next one gets its turn.
    if (document.activeElement === target) return;
  }
};

/**
 * Rows, and a button that adds to them. The focus stays on the button while it loads or when that
 * fails, and then goes to the first new row, so that a keyboard user reads on from there (ADR-0078).
 */
export const LoadMore = ({
  children,
  items,
  count,
  hasMore,
  isLoading,
  isError,
  onLoadMore,
}: LoadMoreProps) => {
  const rowsRef = useRef<HTMLDivElement>(null);
  /** Where the first new row will be, from the press until the rows are there. */
  const firstNewRef = useRef<number | null>(null);
  const isOnButtonRef = useRef(false);

  useEffect(() => {
    const firstNew = firstNewRef.current;
    if (firstNew === null || isLoading) return;
    // It failed, so the button is still there to press again.
    if (count <= firstNew && hasMore) return;

    firstNewRef.current = null;
    // Not if the user has gone elsewhere meanwhile. With no new rows after all, the last one.
    if (isOnButtonRef.current) focusRow(rowsRef.current, Math.min(firstNew, count - 1));
  }, [count, hasMore, isLoading]);

  const handlePress = () => {
    firstNewRef.current = count;
    onLoadMore();
  };

  return (
    <div className="flex flex-col gap-4">
      <div ref={rowsRef}>{children}</div>

      {hasMore ? (
        <div className="flex flex-col items-center gap-2">
          {isError && !isLoading ? (
            <ErrorMessage message="Couldn't load more. Try again." className="w-auto" />
          ) : null}
          <Button
            onClick={handlePress}
            loading={isLoading}
            onFocus={() => {
              isOnButtonRef.current = true;
            }}
            onBlur={({ currentTarget }) => {
              // Leaving the window blurs it too, but it is still the active element then.
              isOnButtonRef.current = document.activeElement === currentTarget;
            }}
          >
            {isLoading ? "Loading…" : "Load more"}
            <span className="sr-only"> {items}</span>
          </Button>
        </div>
      ) : null}

      <div className="sr-only" aria-live="polite">
        {isLoading ? `Loading more ${items}` : ""}
      </div>
    </div>
  );
};
