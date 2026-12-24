import { atom } from "jotai";

/**
 * Whether the user closed the dashboard's reminder to confirm their email. In memory only, so it
 * comes back with the next document load. Signing out is one (`useSignOut`), so the next person at
 * the browser starts with it open.
 */
export const emailNoticeDismissedAtom = atom(false);
