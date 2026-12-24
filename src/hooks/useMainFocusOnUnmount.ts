import type { RefObject } from "react";
import { useEffect } from "react";

/**
 * Hands focus to the page's `main` when the element of `ref` unmounts with focus in it.
 *
 * Focus would otherwise fall to the body, sending a keyboard or screen-reader user back to the top
 * of the document (register row F-45). It moves only if focus has been in the element and is lost
 * now. If the user had moved on, to a link say, focus is left where they put it; and an element
 * focus never entered, as on Strict Mode's extra cleanup in `next dev`, moves nothing.
 */
export const useMainFocusOnUnmount = (ref: RefObject<HTMLElement | null>) => {
  useEffect(() => {
    const element = ref.current;
    const main = element?.closest("main");
    let hasHadFocus = false;
    const onFocusIn = () => {
      hasHadFocus = true;
    };
    element?.addEventListener("focusin", onFocusIn);

    return () => {
      element?.removeEventListener("focusin", onFocusIn);
      const active = document.activeElement;
      const isLost = !active || active === document.body || !active.isConnected;
      if (main && hasHadFocus && isLost) main.focus();
    };
  }, [ref]);
};
