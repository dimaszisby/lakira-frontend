"use client";

import type { CSSProperties, ReactNode } from "react";
import { useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/cn";

export type KeepHeightProps = {
  /** Grey rows stand in for the answer. On a first load nothing was shown before, so nothing is kept. */
  isLoading: boolean;
  className?: string;
  /** Everything the list can show: its rows, a message, an error, and the grey rows. */
  children: ReactNode;
};

const keptHeightStyle = (height: number) => ({ "--kept-height": `${height}px` }) as CSSProperties;

/**
 * Keeps a list as tall as what it last showed until the next answer is in. The grey rows are shorter
 * than a message, and a page that gets shorter while it is scrolled to its end moves (ADR-0083).
 */
export const KeepHeight = ({ isLoading, className, children }: KeepHeightProps) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  // Known before it is needed: once the grey rows are there, it is too late to measure.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || isLoading) return;

    const observer = new ResizeObserver(() => setHeight(box.getBoundingClientRect().height));
    observer.observe(box);
    return () => observer.disconnect();
  }, [isLoading]);

  return (
    <div
      ref={boxRef}
      className={cn("keep-height flex flex-col", className)}
      style={isLoading && height !== null ? keptHeightStyle(height) : undefined}
    >
      {children}
    </div>
  );
};
