import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useTransition } from "react";

import { isOpenedFromApp } from "@/lib/dialog-origin";
import { dialogPage } from "@/lib/routes";

type Deleted = {
  /** The path of the page of what was deleted. The pages below it, such as its tabs, count too. */
  ownPage: string;
  /** The list to show in its place, given the query of that page. */
  listHref: (query: URLSearchParams) => string;
};

const isWithin = (pathname: string, page: string): boolean =>
  pathname === page || pathname.startsWith(`${page}/`);

/**
 * The ways out of a dialog that has an address of its own.
 *
 * Over the page it was opened from, both go back, which restores that page as it was. So it is
 * asked for again, or a change made in the dialog does not show on it (#388).
 *
 * Opened by its address, the dialog has no page of the app behind it, and going back would leave
 * the app. The page it belongs to then takes its place (ADR-0082). That page has to be fetched:
 * while `isLeaving` is true, render a placeholder instead of the form, which could otherwise be
 * sent again.
 */
export const useDialogRoute = () => {
  const router = useRouter();
  const [isLeaving, startLeaving] = useTransition();

  // As it was when the dialog opened. When the user presses Back during a save, the answer comes with
  // the address of the page behind the dialog in the bar (#413).
  const address = useRef("");
  useEffect(() => {
    address.current = window.location.pathname;
  }, []);

  const ways = useMemo(() => {
    // A layout that the dialog shares with the page is kept as it was, so it is asked for again.
    const open = (href: string) => {
      startLeaving(() => {
        router.replace(href);
        router.refresh();
      });
    };

    return {
      /** After a save, or when the user closes it. */
      close: () => {
        if (!isOpenedFromApp(address.current)) {
          open(dialogPage(address.current));
          return;
        }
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
        if (!isOpenedFromApp(address.current)) {
          const page = dialogPage(address.current);
          open(isWithin(page, ownPage) ? listHref(new URLSearchParams()) : page);
          return;
        }
        const onBack = () => {
          const { pathname, search } = window.location;
          if (isWithin(pathname, ownPage)) {
            router.replace(listHref(new URLSearchParams(search)));
          } else {
            router.refresh();
          }
        };
        window.addEventListener("popstate", onBack, { once: true });
        router.back();
      },
    };
  }, [router]);

  return { ...ways, isLeaving };
};
