"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback } from "react";

import type { QueryParams } from "@/lib/routes";

type RouteSyncOptions<T> = {
  serialize: (state: T) => QueryParams;
  /** The address of the page that keeps the state, with this query. */
  buildHref: (query: QueryParams) => string;
};

type RouteSyncHandler<T> = (
  next: T,
  options?: { method?: "replace" | "push"; scroll?: boolean },
) => void;

/**
 * Normalizes the "sync component state to URL search params" pattern.
 * Provide a serialize function and the page's href builder, and receive a memoized updater.
 *
 * The updater does nothing while the browser is at another path: the page is then behind a dialog,
 * and the address is the dialog's (ADR-0084). It is a new function once the browser is back, so an
 * effect that depends on it runs again.
 */
export const useRouteSync = <T>({
  serialize,
  buildHref,
}: RouteSyncOptions<T>): RouteSyncHandler<T> => {
  const router = useRouter();
  const pathname = usePathname();

  return useCallback(
    (next, options) => {
      const href = buildHref(serialize(next));
      const [page] = href.split("?");
      // The browser's bar as well, which is ahead of `pathname` while Back is loading a page.
      if (page !== pathname || page !== window.location.pathname) return;
      const navigate = options?.method === "push" ? router.push : router.replace;
      navigate(href, { scroll: options?.scroll ?? false });
    },
    [buildHref, pathname, router, serialize],
  );
};
