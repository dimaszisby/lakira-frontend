"use client";

import { Plus } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { OutdatedRows } from "@/components/ui/OutdatedRows";
import MetricTable from "@/features/metrics/components/MetricTable";
import { mobileColumns } from "@/features/metrics/components/table-config";
import {
  useDeleteMetric,
  useMetricInfiniteViaCursor,
  useMetricsListPaginationViaCursor,
} from "@/features/metrics/hooks";
import type { MetricListSearchParams } from "@/features/metrics/listSearchParams";
import type { MetricSortParamViaCursor } from "@/features/metrics/sort";
import {
  DEFAULT_METRIC_SORT,
  isSortableColumn,
  METRICS_PAGE_SIZE,
  nextSortForColumn,
  parseSort,
} from "@/features/metrics/sort";
import type { MetricPreviewVM } from "@/features/metrics/view-models";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useRouteParams } from "@/hooks/useRouteParams";
import { metricCategoryRoutes, metricRoutes } from "@/lib/routes";
import { makeOnColumnSort } from "@/lib/sort/makeOnColumnSort";
import { handleApiError } from "@/services/api/handleApiError";
import { useCategoryMetricSearchState } from "@/src/features/metrics/hooks/category-metric.search-state";
import { Button } from "@/ui/Button";
import { EmptyDataIndicator } from "@/ui/EmptyDataIndicator";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { ErrorPanel } from "@/ui/ErrorPanel";
import { NoSearchResults } from "@/ui/NoSearchResults";
import { Pagination } from "@/ui/Pagination";
import { SearchInput } from "@/ui/SearchInput";
import { SkeletonLoader } from "@/ui/SkeletonLoader";
import { SortChipGroup } from "@/ui/SortChipGroup";
import { listStatus } from "@/utils/list-status";

type MetricListSectionProps = {
  initialParams: MetricListSearchParams;
};

const MetricListSection = ({ initialParams }: MetricListSectionProps) => {
  const router = useRouter();
  const { categoryId } = useRouteParams<{ categoryId: string }>({ required: ["categoryId"] });
  const { params, replaceParams } = useCategoryMetricSearchState(categoryId, initialParams);
  const prefetchedMetricIds = useRef<Set<string>>(new Set());

  const [searchValue, setSearchValue] = useState(() => params.q ?? "");
  const debouncedSearch = useDebouncedValue(searchValue, 300);

  useEffect(() => {
    const nextQ = debouncedSearch.trim();
    if ((params.q ?? "") === nextQ) return;
    replaceParams({ ...params, q: nextQ, page: 1 });
  }, [debouncedSearch, params, replaceParams]);

  const limit = params.limit ?? METRICS_PAGE_SIZE;
  const sort: MetricSortParamViaCursor = params.sort ?? DEFAULT_METRIC_SORT;
  const { field: sortField, dir: sortDir } = useMemo(() => parseSort(sort), [sort]);
  const isPages = params.mode === "pages";

  const queryOptions = useMemo(() => {
    const base: {
      limit: number;
      sort: MetricSortParamViaCursor;
      q?: string;
      filter: { categoryId: string };
    } = { limit, sort, filter: { categoryId } };
    if (params.q) base.q = params.q;
    return base;
  }, [limit, sort, params.q, categoryId]);

  const infinite = useMetricInfiniteViaCursor({ ...queryOptions, enabled: !isPages });
  const pages = useMetricsListPaginationViaCursor({
    ...queryOptions,
    page: params.page,
    enabled: isPages,
  });

  const handleParamsChange = useCallback(
    (next: Partial<typeof params>) => {
      replaceParams({ ...params, ...next });
    },
    [params, replaceParams],
  );

  const onColumnSort = useMemo(
    () =>
      makeOnColumnSort(isSortableColumn, nextSortForColumn, (column) => {
        if (!isSortableColumn(column)) return;
        const nextSort = nextSortForColumn(sort, column);
        handleParamsChange({ sort: nextSort, page: 1 });
      }),
    [handleParamsChange, sort],
  );

  const handlePageChange = useCallback(
    (nextPage: number) => {
      pages.setPage(nextPage);
      handleParamsChange({ page: nextPage });
    },
    [handleParamsChange, pages],
  );

  const handleRowClick = useCallback(
    (metric: MetricPreviewVM) => router.push(metricRoutes.detail(metric.id)),
    [router],
  );

  const handlePrefetchMetric = useCallback(
    (metric: MetricPreviewVM) => {
      if (prefetchedMetricIds.current.has(metric.id)) return;
      prefetchedMetricIds.current.add(metric.id);
      void router.prefetch(metricRoutes.detail(metric.id));
    },
    [router],
  );

  // Both open over this page, and a new metric starts in this category (#344).
  const handleAddMetric = useCallback(() => {
    router.push(metricCategoryRoutes.modal.metric(categoryId));
  }, [router, categoryId]);

  const handleEditMetric = useCallback(
    (metric: MetricPreviewVM) =>
      router.push(metricCategoryRoutes.modal.metric(categoryId, metric.id)),
    [router, categoryId],
  );

  // The dialog returns focus to where it was, and the empty list's button is gone once something is
  // saved, so this hands focus to the button above the list first, as on the Metrics page (#330).
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const handleCreateFirst = useCallback(() => {
    addButtonRef.current?.focus();
    handleAddMetric();
  }, [handleAddMetric]);

  const { deleteMetric } = useDeleteMetric();
  const [deleteError, setDeleteError] = useState<Error | null>(null);

  const deleteMetricAsync = useCallback(
    async (metric: MetricPreviewVM) => {
      setDeleteError(null);
      try {
        await deleteMetric(metric.id);
      } catch (error) {
        setDeleteError(error as Error);
      }
    },
    [deleteMetric],
  );

  const handleDeleteMetric = useCallback(
    (metric: MetricPreviewVM) => {
      void deleteMetricAsync(metric);
    },
    [deleteMetricAsync],
  );

  const list = isPages ? pages : infinite;
  const status = listStatus(list);

  const header = (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <SearchInput
        value={searchValue}
        onChange={setSearchValue}
        onClear={() => setSearchValue("")}
        isLoading={
          isPages
            ? pages.isFetching && !!pages.items.length
            : infinite.isFetching && !infinite.isFetchingNextPage
        }
        placeholder="Search metrics…"
        className="flex-1"
      />
      <div className="flex gap-2">
        <Button
          ref={addButtonRef}
          variant="primary"
          onClick={handleAddMetric}
          leftIcon={<Plus size={18} />}
        >
          Add Metric
        </Button>
      </div>
    </div>
  );

  const deleteAlert = deleteError ? (
    <p role="alert" className="text-sm text-status-error">
      {handleApiError(deleteError).join(", ")}
    </p>
  ) : null;

  const paginatedSection = (
    <OutdatedRows isOutdated={pages.isPlaceholderData}>
      <MetricTable
        metrics={pages.items}
        sortBy={sortField}
        sortOrder={sortDir}
        onSort={(col) => onColumnSort(String(col))}
        onEdit={handleEditMetric}
        onDelete={handleDeleteMetric}
        onRowClick={handleRowClick}
        onRowHover={handlePrefetchMetric}
      />
    </OutdatedRows>
  );

  const infiniteSection = (
    <>
      <MetricTable
        metrics={infinite.items}
        sortBy={sortField}
        sortOrder={sortDir}
        onSort={(col) => onColumnSort(String(col))}
        onEdit={handleEditMetric}
        onDelete={handleDeleteMetric}
        onRowClick={handleRowClick}
        variant="mobile"
        onRowHover={handlePrefetchMetric}
      />
      {infinite.hasNextPage ? (
        <div className="flex flex-col items-center gap-2">
          {infinite.isFetchNextPageError && !infinite.isFetchingNextPage ? (
            <ErrorMessage message="Couldn't load more. Try again." className="w-auto" />
          ) : null}
          <Button
            onClick={() => {
              void infinite.fetchNextPage();
            }}
            disabled={infinite.isFetchingNextPage}
          >
            {infinite.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      {header}
      {deleteAlert}
      <SortChipGroup
        sortBy={sortField as keyof MetricPreviewVM}
        sortOrder={sortDir}
        onSort={(key) => onColumnSort(String(key))}
        columns={mobileColumns}
        className="lg:hidden"
      />

      {status === "loading" ? (
        <SkeletonLoader count={10} itemClassName="h-10" />
      ) : status === "error" ? (
        <ErrorPanel
          title="This category's metrics couldn't be loaded"
          message={handleApiError(list.error).join(", ")}
          onRetry={() => void list.refetch()}
        />
      ) : status === "empty" && params.q ? (
        <NoSearchResults items="metrics" query={params.q} />
      ) : status === "empty" ? (
        <EmptyDataIndicator
          title="No metrics in this category yet"
          description="Create a metric and it shows up here."
          action={<Button onClick={handleCreateFirst}>Create a metric</Button>}
        />
      ) : isPages ? (
        paginatedSection
      ) : (
        infiniteSection
      )}

      {/* Outside the rows, so that it keeps focus, and a way back, when a later page fails. */}
      {isPages && (status === "filled" || (status !== "empty" && pages.canPrev)) ? (
        <Pagination
          page={pages.page}
          pageSize={limit}
          total={pages.totalCount}
          onChange={handlePageChange}
          canPrev={pages.canPrev}
          canNext={pages.canNext}
        />
      ) : null}
    </div>
  );
};

export default MetricListSection;
