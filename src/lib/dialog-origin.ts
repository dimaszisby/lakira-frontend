import { isProtectedAppPath } from "./auth-paths";

/**
 * The part of the browser's Navigation API that is used here. TypeScript 5.9 does not have it, and
 * browsers before Chrome 102, Safari 26.2 and Firefox 147 do not either.
 */
type HistoryEntry = {
  index: number;
  url: string | null;
  /** Whether the app itself moved between this entry and the current one, without a page load. */
  sameDocument: boolean;
};
type NavigationApi = { entries: () => HistoryEntry[]; currentEntry: HistoryEntry | null };

const isLoadedAt = (pathname: string): boolean => {
  const [load] = performance.getEntriesByType?.("navigation") ?? [];
  return load !== undefined && new URL(load.name).pathname === pathname;
};

/**
 * Whether the dialog at `pathname` was opened from a signed-in page of the app, so that going back
 * shows that page. If not, it was opened by its address or by signing in, and going back shows
 * whatever came before, which can be outside the app (ADR-0082).
 */
export const isOpenedFromApp = (pathname: string): boolean => {
  const { navigation } = window as Window & { navigation?: NavigationApi };

  // An older browser cannot say what is behind the dialog. A document that was loaded at this very
  // address did not get here from another page of the app, except by a reload.
  if (!navigation?.currentEntry) return !isLoadedAt(pathname);

  const previous = navigation.entries()[navigation.currentEntry.index - 1];
  return Boolean(
    previous?.sameDocument && previous.url && isProtectedAppPath(new URL(previous.url).pathname),
  );
};
