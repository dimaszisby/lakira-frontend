import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

type OutdatedRowsProps = {
  /** The rows belong to the page, sort or search before this one, which is still loading. */
  isOutdated: boolean;
  className?: string;
  children: ReactNode;
};

/**
 * Dims a list's rows while the ones that belong there load, so that they are not read as those of
 * the new page. A quick answer comes before the dimming, which waits a moment.
 */
export const OutdatedRows = ({ isOutdated, className, children }: OutdatedRowsProps) => (
  <div
    aria-busy={isOutdated || undefined}
    className={cn(
      className,
      isOutdated && "opacity-50 transition-opacity delay-200 motion-reduce:transition-none",
    )}
  >
    {children}
  </div>
);
