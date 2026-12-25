import { useCallback, useState } from "react";

/**
 * Which page of a list is shown. It starts at the page the address names and follows the address
 * from there, and `setPage` is ahead of it: the address only changes once the router is done.
 *
 * `listKey` says which list this is, sort and search included. Another list starts at the address's
 * page at once, so that no request is made for the old page of the new list.
 */
export function useCursorPager(listKey: string, addressPage = 1) {
  const named = Math.max(1, Math.floor(addressPage));
  const [state, setState] = useState({ listKey, named, page: named });

  // Set while rendering, so React renders again with it before anything is shown or requested.
  if (state.listKey !== listKey || state.named !== named) {
    setState({ listKey, named, page: named });
  }

  const setPage = useCallback((page: number) => setState((prev) => ({ ...prev, page })), []);

  return { page: state.page, setPage };
}
