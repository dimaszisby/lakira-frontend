"use client";

import { useEffect, useRef, useState } from "react";

import {
  addressInBar,
  forgetNavigation,
  isNavigationOnItsWay,
  onPageReopened,
} from "@/lib/navigation-on-its-way";

/** How long after the last key a list searches. */
const SEARCH_DELAY_MS = 350;

/**
 * The text of a list's search field, for a list that keeps its search in its address (ADR-0085).
 *
 * The field shows the address's search, `q`, except for what is typed and not searched yet. When a
 * link, Back or Forward leads to another search, the field takes that over. `onSearch` writes a new
 * one to the address. It has to be a new function once the page is back from behind a dialog, as the
 * one of `useRouteSync` is, so that a search that could not be written then is written after all.
 */
export const useListSearch = (q: string, onSearch: (q: string) => void) => {
  const [typed, setTyped] = useState<string | null>(null);
  // The search that this field asked for. When it arrives, the user may be typing on already.
  const [asked, setAsked] = useState<string | null>(null);
  const [lastQ, setLastQ] = useState(q);
  if (lastQ !== q) {
    setLastQ(q);
    setAsked(null);
    if (q !== asked) setTyped(null);
  }

  const timer = useRef(0);
  useEffect(() => {
    const next = typed?.trim();
    if (next === undefined || next === q) return;
    const address = addressInBar();
    timer.current = window.setTimeout(() => {
      // `onSearch` belongs to the address of that time. At another one, the list starts this again.
      if (addressInBar() !== address || isNavigationOnItsWay()) return;
      setAsked(next);
      onSearch(next);
      forgetNavigation();
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer.current);
  }, [onSearch, q, typed]);

  // A link to this list opens it afresh, also when what is typed is not searched yet.
  useEffect(
    () =>
      onPageReopened(() => {
        window.clearTimeout(timer.current);
        setTyped(null);
      }),
    [],
  );

  return [typed ?? q, setTyped] as const;
};
