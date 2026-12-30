"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";

import { metricRoutes } from "@/lib/routes";

import { useMetricDetail } from "./MetricDetailContext";

/** `segment` is the part of the address below the metric's own, for the tabs that have one. */
const tabs = [
  {
    key: "overview",
    label: "Overview",
    href: (metricId: string) => metricRoutes.overview(metricId),
    segment: null,
  },
  {
    key: "logs",
    label: "Logs",
    href: (metricId: string) => metricRoutes.logs(metricId),
    segment: "logs",
  },
  {
    key: "settings",
    label: "Settings",
    href: (metricId: string) => metricRoutes.settings(metricId),
    segment: "settings",
  },
] as const;

const [overview] = tabs;

const MetricDetailTabs = () => {
  const { metricId } = useMetricDetail();
  // The page that the layout shows, not the address: that is the dialog's while one is open over the
  // page (ADR-0084). "Edit Metric" opened by its address has no tab behind it, and closes to Overview.
  const segment = useSelectedLayoutSegment();
  const { key: activeTabKey } = tabs.find((tab) => tab.segment === segment) ?? overview;

  return (
    <div className="w-full px-4">
      <nav aria-label="Metric tabs" className="metric-tab-rail flex items-end gap-1 border-b">
        {tabs.map((tab, index) => {
          const isActive = tab.key === activeTabKey;
          const nextTab = tabs[index + 1];
          const hasActiveNeighbor =
            nextTab?.key === activeTabKey || tabs[index - 1]?.key === activeTabKey;

          return (
            <div key={tab.key} className="relative flex-1">
              <Link
                href={tab.href(metricId)}
                aria-current={isActive ? "page" : undefined}
                className={`relative flex w-full items-center justify-center rounded-t-xl border px-4 text-center transition-all ${
                  isActive
                    ? "metric-tab-active -mb-px border-border border-b-surface py-3 text-sm font-semibold text-ink shadow-sm"
                    : "metric-tab-inactive border-b-border bg-surface2 py-2.5 text-sm font-medium text-ink-secondary hover:bg-surface hover:text-ink"
                }`}
              >
                <span className="relative z-10">{tab.label}</span>
              </Link>
              {index < tabs.length - 1 ? (
                <span
                  aria-hidden
                  className={`pointer-events-none absolute right-0 top-3 h-5 w-px ${
                    hasActiveNeighbor ? "bg-transparent" : "metric-tab-divider"
                  }`}
                />
              ) : null}
            </div>
          );
        })}
      </nav>
    </div>
  );
};

export default MetricDetailTabs;
