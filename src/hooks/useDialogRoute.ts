import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useTransition } from "react";

import { isProtectedAppPath } from "@/lib/auth-paths";
import { isOpenedFromApp } from "@/lib/dialog-origin";
import { isNavigationOnItsWay } from "@/lib/navigation-on-its-way";
import { dialogPage } from "@/lib/routes";
import { showError } from "@/lib/show-error";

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
 *
 * A form calls these when its answer comes, and the user may have left by then: with Back, or by
 * closing the dialog. They then update the page the user is on, and move nobody (ADR-0086).
 */
export const useDialogRoute = () => {
  const router = useRouter();
  const [isLeaving, startLeaving] = useTransition();

  // As it was when the dialog opened. With Back, the bar has the next address before the page changes.
  const address = useRef("");
  // The address alone does not tell: the same dialog can be open again when the answer comes.
  const isOpen = useRef(false);
  useEffect(() => {
    address.current = window.location.pathname;
    isOpen.current = true;
    // Forward brings back a dialog that was closed, when the page under it had not loaded yet.
    const onMove = () => {
      if (window.location.pathname === address.current) isOpen.current = true;
    };
    window.addEventListener("popstate", onMove);
    return () => {
      isOpen.current = false;
      window.removeEventListener("popstate", onMove);
    };
  }, []);

  const ways = useMemo(() => {
    const isInBar = () => window.location.pathname === address.current;
    const isLeft = () => !isOpen.current || !isInBar();

    // A page that needs no session shows nothing that a change makes old. The sign-in page, asked
    // for again, would even send a signed-in user on.
    const refresh = () => {
      if (isProtectedAppPath(window.location.pathname)) router.refresh();
    };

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
        if (isLeft()) {
          refresh();
          return;
        }
        isOpen.current = false;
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
        const leavePage = () => {
          const { pathname, search } = window.location;
          // Next drops a navigation that is loading when another one starts. The user has pressed
          // something on that page, and it leads away from there too.
          if (isWithin(pathname, ownPage) && !isNavigationOnItsWay()) {
            router.replace(listHref(new URLSearchParams(search)));
          } else {
            refresh();
          }
        };

        if (!isInBar()) {
          leavePage();
          return;
        }
        if (!isOpenedFromApp(address.current)) {
          const page = dialogPage(address.current);
          open(isWithin(page, ownPage) ? listHref(new URLSearchParams()) : page);
          return;
        }
        window.addEventListener("popstate", leavePage, { once: true });
        // The user may have closed it just now, and the browser is on its way back.
        if (isOpen.current) router.back();
        isOpen.current = false;
      },

      /**
       * After a refusal, with what to say to a user who has left. A dialog that is still open shows
       * the refusal itself (ADR-0087).
       */
      tellRefusal: (message: string) => {
        if (message && isLeft()) showError(message);
      },
    };
  }, [router]);

  return { ...ways, isLeaving };
};
