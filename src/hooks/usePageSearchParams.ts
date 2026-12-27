"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

/**
 * The query of a page's own address, for a page that keeps its search, sort or period there.
 *
 * A page stays on screen behind a dialog that has an address of its own, and `useSearchParams` then
 * gives it the dialog's query. This keeps the page's own until the browser is back at `page`
 * (ADR-0084). It is `null` for a page that has not been at its address yet.
 */
export const usePageSearchParams = (page: string): URLSearchParams | null => {
  const isHere = usePathname() === page;
  const search = useSearchParams().toString();

  const [lastSearch, setLastSearch] = useState<string | null>(null);
  if (isHere && lastSearch !== search) setLastSearch(search);

  const ownSearch = isHere ? search : lastSearch;
  return useMemo(() => (ownSearch === null ? null : new URLSearchParams(ownSearch)), [ownSearch]);
};
