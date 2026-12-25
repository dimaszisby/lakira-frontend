import { useMemo, useSyncExternalStore } from "react";

// `next/navigation` with an address that moves, for a list that keeps its page, sort and search in
// it. Use it as the mock itself:
// jest.mock("next/navigation", () => jest.requireActual("@/src/test-utils/movable-navigation"));
let search = "";
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Moves the address, as a link or the Back button does. Call it before a render to start there. */
export const goTo = (href: string) => {
  search = href.split("?")[1] ?? "";
  listeners.forEach((listener) => listener());
};

export const currentSearch = () => new URLSearchParams(search);

const router = {
  push: jest.fn(),
  replace: goTo,
  prefetch: jest.fn(),
};

export const useRouter = () => router;
export const usePathname = () => "/list";
export const useParams = () => ({ categoryId: "cat-1" });
export const useSearchParams = () => {
  const current = useSyncExternalStore(subscribe, () => search);
  return useMemo(() => new URLSearchParams(current), [current]);
};
