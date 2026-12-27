import type { RouterTransitionType } from "next";

/** Without the part after `#`, which a link within the page changes. */
const addressOf = ({ pathname, search }: Location | URL) => pathname + search;

/**
 * The address in the browser's bar. It can be ahead of the page: Back changes it first, and loads the
 * page after that.
 */
export const addressInBar = () => addressOf(window.location);

/** The address that the latest navigation started from, unless it leads to that same address. */
let startedFrom: string | null = null;

const reopenListeners = new Set<() => void>();

/**
 * Calls the listener when the user presses a link to the page that is open, whatever its query is.
 * Returns the function that ends it.
 */
export const onPageReopened = (listener: () => void) => {
  reopenListeners.add(listener);
  return () => {
    reopenListeners.delete(listener);
  };
};

/** `src/instrumentation-client.ts` calls this at the start of every navigation. */
export const noteNavigation = (url: string, type: RouterTransitionType) => {
  const here = addressInBar();
  const target = new URL(url, window.location.href);
  startedFrom = addressOf(target) === here ? null : here;
  // Only a press pushes. A sort or a search replaces the address, and closing a dialog goes back.
  if (type === "push" && target.pathname === window.location.pathname) {
    reopenListeners.forEach((listener) => listener());
  }
};

/** For a navigation that anything the user does may replace, such as a search that is typed. */
export const forgetNavigation = () => {
  startedFrom = null;
};

/**
 * Whether the app is still loading what a link, a button or a row leads to. Next drops that
 * navigation when another one starts, so what the user did not press waits for it (ADR-0085).
 */
export const isNavigationOnItsWay = () => startedFrom === addressInBar();
