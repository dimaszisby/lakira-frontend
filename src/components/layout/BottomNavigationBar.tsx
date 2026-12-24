import Link from "next/link";

import { cn } from "@/lib/cn";

import type { NavigationListProps } from "./type";

const BottomNavigationBar: React.FC<NavigationListProps> = ({
  navItems,
  pathname,
  onLinkClick,
  className,
}) => {
  if (!navItems?.length) {
    return null;
  }

  return (
    <nav
      className={cn(
        "chrome-bar fixed inset-x-0 bottom-0 z-30 flex border-t border-surface2 px-1 py-2 backdrop-blur sm:px-2",
        "lg:hidden",
        className,
      )}
      aria-label="Primary navigation"
    >
      {/* The five labels need about 275 px, so on a phone each tab is as wide as its label and shares
          what is left: with equal tabs, padding and gaps, a 360 px screen cut Account off (#337). */}
      <ul className="flex w-full items-center justify-between sm:gap-1">
        {navItems.map((item) => {
          const isActive =
            pathname === item.href || (pathname.startsWith(item.href) && item.href !== "/");

          return (
            <li key={item.href} className="flex-auto sm:flex-1">
              <Link
                href={item.href}
                onClick={onLinkClick}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center rounded-xl py-1 text-xs font-medium transition sm:px-2",
                  // The label stays in the text colour: brand pink is 1.88:1 on the bar, and the
                  // icon carries the accent instead (cypress-a11y-e2e D-08).
                  isActive ? "font-semibold text-ink" : "text-ink-secondary hover:text-ink",
                )}
              >
                <item.icon size={20} className={isActive ? "text-brand-primary" : undefined} />
                <span className="mt-1">{item.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

export default BottomNavigationBar;
