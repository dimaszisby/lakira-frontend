"use client";

import { useEffect } from "react";

import { hardReload } from "@/lib/hard-navigate";

/**
 * Never show a signed-in page from the browser's back-forward cache: hide it as
 * it goes in, and load it again if it comes back out (S-19, #286, ADR-0065).
 *
 * Sign-out loads `/login` as a new document (`useSignOut`), but the browser may
 * keep the signed-in document it left, frozen, and show it again on Back without
 * a request. The `no-store` that Next sends on every signed-in page does not
 * prevent that everywhere:
 *
 * - Chrome stores `no-store` pages since 2025, and evicts one when a cookie
 *   changes, which sign-out does.
 * - Safari stores them and does not evict on a cookie change: its maintainers
 *   hold that `Cache-Control` governs the HTTP cache only.
 *
 * So the page does it itself. Hiding on `pagehide` is what keeps the account off
 * the screen while the reload is in flight; it runs as the document is put away,
 * after the next one was requested, so nobody sees it go blank. The reload goes
 * through `src/proxy.ts`, which sends a signed-out visitor to `/login` and
 * renders the page fresh for anyone else.
 */
export const useReloadOnBackForwardRestore = (): void => {
  useEffect(() => {
    const hideWhenStored = (event: PageTransitionEvent) => {
      if (event.persisted) document.documentElement.style.visibility = "hidden";
    };
    const reloadWhenRestored = (event: PageTransitionEvent) => {
      if (event.persisted) hardReload();
    };

    window.addEventListener("pagehide", hideWhenStored);
    window.addEventListener("pageshow", reloadWhenRestored);
    return () => {
      window.removeEventListener("pagehide", hideWhenStored);
      window.removeEventListener("pageshow", reloadWhenRestored);
    };
  }, []);
};
