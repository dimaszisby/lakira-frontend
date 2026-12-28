import { useCallback, useEffect, useRef } from "react";

import { isNavigationOnItsWay } from "@/lib/navigation-on-its-way";
import { showError } from "@/lib/show-error";

/**
 * For a form on a page, which shows a refusal itself while the user is there. Call what this returns in
 * the `catch` as well: it tells a user who has left (ADR-0088). `id` is for `closeError`, at a new try.
 * It cannot see whether the form's own text is on the screen: see `CategorySelect`, whose list can close.
 *
 * Send the change with `mutateAsync`. A callback given to `mutate` does not run once the page is gone.
 *
 * A dialog with an address of its own has this from `useDialogRoute`.
 */
export const useTellRefusal = () => {
  const address = useRef("");
  const isMounted = useRef(false);
  useEffect(() => {
    address.current = window.location.pathname;
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  return useCallback((message: string, id: string) => {
    const isLeft =
      !isMounted.current ||
      window.location.pathname !== address.current ||
      // The page is still there while the next one loads, and would take the refusal with it.
      isNavigationOnItsWay();
    if (isLeft) showError(message, id);
  }, []);
};
