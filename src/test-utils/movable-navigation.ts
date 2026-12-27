import { useMemo, useSyncExternalStore } from "react";

import { noteNavigation } from "@/lib/navigation-on-its-way";

// `next/navigation` with an address that moves, for a list that keeps its page, sort and search in
// it. Moving to a dialog's address leaves the list on screen, as its slot does. Use it as the mock
// itself:
// jest.mock("next/navigation", () => jest.requireActual("@/src/test-utils/movable-navigation"));
let pathname = "/";
let search = "";
let onItsWay: string | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Moves the address, as a link or the Back button does. Call it before a render to start there. */
export const goTo = (href: string) => {
  onItsWay = null;
  [pathname, search = ""] = href.split("?");
  window.history.replaceState(null, "", href);
  noteNavigation(href, "traverse");
  listeners.forEach((listener) => listener());
};

/** Starts a navigation that is slow to load, as a press does. Another one before `arrive` ends it. */
export const startGoingTo = (href: string) => {
  onItsWay = href;
  noteNavigation(href, "push");
};
export const arrive = () => {
  if (onItsWay) goTo(onItsWay);
};

export const currentPath = () => pathname;
export const currentSearch = () => new URLSearchParams(search);

const router = {
  push: jest.fn(),
  replace: goTo,
  prefetch: jest.fn(),
};

export const useRouter = () => router;
export const usePathname = () => useSyncExternalStore(subscribe, currentPath);
export const useParams = () => ({ categoryId: "cat-1" });
export const useSearchParams = () => {
  const current = useSyncExternalStore(subscribe, () => search);
  return useMemo(() => new URLSearchParams(current), [current]);
};
