import { useRouter } from "next/navigation";
import { useMemo } from "react";

type Deleted = {
  /** The path of the page of what was deleted. The pages below it, such as its tabs, count too. */
  ownPage: string;
  /** The list to show in its place, given the query of that page. */
  listHref: (query: URLSearchParams) => string;
};

/**
 * The ways out of a dialog that has an address of its own, over the page it was opened from.
 *
 * Both go back, which restores that page as it was. So it is asked for again, or a change made in
 * the dialog does not show on it (#388).
 */
export const useDialogRoute = () => {
  const router = useRouter();

  return useMemo(
    () => ({
      /** After a save, or when the user closes it. */
      close: () => {
        router.back();
        setTimeout(() => {
          router.refresh();
        }, 0);
      },

      /**
       * After a deletion. The page under the dialog may be that of what is gone, and only the
       * address says so once the browser is back there. The list then takes that page's place,
       * so that Back does not lead to it either (ADR-0079).
       */
      leaveDeleted: ({ ownPage, listHref }: Deleted) => {
        const onBack = () => {
          const { pathname, search } = window.location;
          if (pathname === ownPage || pathname.startsWith(`${ownPage}/`)) {
            router.replace(listHref(new URLSearchParams(search)));
          } else {
            router.refresh();
          }
        };
        window.addEventListener("popstate", onBack, { once: true });
        router.back();
      },
    }),
    [router],
  );
};
