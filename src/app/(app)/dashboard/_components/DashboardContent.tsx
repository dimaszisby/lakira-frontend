"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useMemo, useRef, useState } from "react";

import { DASHBOARD_VIZ_LIMIT } from "@/features/data-visualizations/dashboardConfig";
import { useDashboardVisualizations } from "@/features/data-visualizations/hooks";
import type { VizQuery } from "@/features/data-visualizations/types";
import { useDashboardFilters } from "@/features/data-visualizations/useDashboardFilters";
import {
  buildVizQuery,
  DEFAULT_FILL,
  DEFAULT_TZ,
} from "@/features/data-visualizations/viz-helpers";
import { useMetricsListPaginationViaCursor } from "@/features/metrics/hooks";
import { DEFAULT_METRIC_SORT } from "@/features/metrics/sort";
import { useOrganizationId } from "@/features/organizations/context";
import { metricRoutes } from "@/lib/routes";
import { handleApiError } from "@/services/api/handleApiError";
import { Button } from "@/ui/Button";
import { EmptyDataIndicator } from "@/ui/EmptyDataIndicator";

import FallbackBanner from "./FallbackBanner";
import MetricCardFromBatch from "./MetricCardFromBatch";

const DashboardContent = () => {
  const { bucket, range } = useDashboardFilters();
  const organizationId = useOrganizationId();

  const base = buildVizQuery(range, bucket, DEFAULT_TZ, DEFAULT_FILL) as VizQuery & {
    limit?: number;
  };
  const query = { ...base, limit: DASHBOARD_VIZ_LIMIT } as const;

  const { data, isFetching, isError, error, isPlaceholderData } = useDashboardVisualizations(
    query,
    { staleTime: 60_000, gcTime: 5 * 60_000 },
  );

  const errorMsg = useMemo(
    () => (error ? handleApiError(error).join(", ") : "Failed to load dashboard"),
    [error],
  );

  // A dismissed banner stays hidden until the organization, range or bucket changes; nothing is
  // stored. While the previous filters' data stands in for the new, the banner is not shown, so it
  // never states the old count for the new range.
  const filtersKey = JSON.stringify({ organizationId, range, bucket });
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const cardsRef = useRef<HTMLElement>(null);

  let body: ReactNode;
  let fallbackCount = 0;
  if (isFetching && !data) {
    body = <SkeletonGrid />;
  } else if (isError) {
    body = <ErrorState message={errorMsg} />;
  } else if (!data?.items.length) {
    body = <EmptyState />;
  } else {
    fallbackCount = isPlaceholderData ? 0 : data.meta.fallbackMetrics;
    body = (
      <section
        ref={cardsRef}
        tabIndex={-1}
        aria-label="Dashboard metrics"
        className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
        {data.items.map((item) => (
          <MetricCardFromBatch key={item.metricId} item={item} tz={data.meta.tz} />
        ))}
      </section>
    );
  }

  const handleDismiss = () => {
    setDismissedKey(filtersKey);
    // The dismiss button unmounts; hand focus to the cards rather than dropping it to the page.
    cardsRef.current?.focus();
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Mounted from the first render, so the banner is announced when it appears in it. */}
      <div role="status">
        {fallbackCount > 0 && dismissedKey !== filtersKey ? (
          <FallbackBanner count={fallbackCount} onDismiss={handleDismiss} />
        ) : null}
      </div>
      {body}
    </div>
  );
};
export default DashboardContent;

const SkeletonGrid = () => {
  return (
    <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="h-64 rounded-2xl border bg-surface p-3 shadow-sm">
          <div className="h-full animate-pulse rounded-md bg-surface2" />
        </div>
      ))}
    </section>
  );
};

const ErrorState = ({ message }: { message: string }) => {
  return (
    <div className="rounded-xl border border-status-error p-6 text-center">
      <p className="text-base font-medium">Something went wrong</p>
      <p className="mt-1 text-sm text-ink-error">{message}</p>
    </div>
  );
};

/**
 * No cards: either the user has no metrics, or each one is hidden from the dashboard. The
 * dashboard's payload counts only the metrics it shows, so this asks the metrics list for its total.
 * It mounts only on an empty dashboard, so nobody with cards pays for the request (#330).
 */
const EmptyState = () => {
  const router = useRouter();
  const { totalCount, isError } = useMetricsListPaginationViaCursor({
    limit: 1,
    sort: DEFAULT_METRIC_SORT,
    enabled: true,
  });

  if (totalCount === undefined && !isError) return <SkeletonGrid />;

  if (totalCount === 0) {
    return (
      <EmptyDataIndicator
        title="No metrics yet"
        description="Create a metric and it shows up here."
        action={
          <Button onClick={() => router.push(metricRoutes.modal.new())}>
            Create your first metric
          </Button>
        }
      />
    );
  }

  return (
    <EmptyDataIndicator
      title="No dashboard metrics yet"
      description="Mark some metrics to show on the dashboard in their settings."
    />
  );
};
