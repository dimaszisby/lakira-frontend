"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { OutdatedRows } from "@/components/ui/OutdatedRows";
import MetricCategoryTable from "@/features/metric-categories/components/MetricCategoryTable";
import { mobileColumns } from "@/features/metric-categories/components/table-config";
import {
  useCreateMetricCategoryDummy,
  useDeleteMetricCategory,
  useMetricCategoryListCursorInfinite,
} from "@/features/metric-categories/hooks";
import { useMetricCategoryListCursorPagination } from "@/features/metric-categories/hooks/list.cursor-page.query";
import type { MetricCategoryListSearchParams } from "@/features/metric-categories/listSearchParams";
import { encodeCategoryReturnParams } from "@/features/metric-categories/listSearchParams";
import {
  DEFAULT_METRIC_CATEGORY_SORT,
  isSortableColumn,
  nextSortForColumn,
  parseSort,
} from "@/features/metric-categories/sort";
import type { MetricCategoryVM } from "@/features/metric-categories/view-models";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { LIST_MODE_DESKTOP_MQ } from "@/hooks/useListMode";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { isDummyActionsEnabled } from "@/lib/env";
import { metricCategoryRoutes } from "@/lib/routes";
import { makeOnColumnSort } from "@/lib/sort/makeOnColumnSort";
import { handleApiError } from "@/services/api/handleApiError";
import { useMetricCategorySearchState } from "@/src/features/metric-categories/hooks/useMetricCategorySearchState";
import { Button } from "@/ui/Button";
import { Card, CardHeader, CardTitle } from "@/ui/Card";
import { EmptyDataIndicator } from "@/ui/EmptyDataIndicator";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { ErrorPanel } from "@/ui/ErrorPanel";
import { ListModeToggle } from "@/ui/ListModeToggle";
import { NoSearchResults } from "@/ui/NoSearchResults";
import { Pagination } from "@/ui/Pagination";
import { SearchInput } from "@/ui/SearchInput";
import { SkeletonLoader } from "@/ui/SkeletonLoader";
import { SortChipGroup } from "@/ui/SortChipGroup";
import { listStatus } from "@/utils/list-status";

const PAGE_SIZE = 50;

type MetricCategoriesPageClientProps = {
  initialParams: MetricCategoryListSearchParams;
};

const MetricCategoriesPageClient = ({ initialParams }: MetricCategoriesPageClientProps) => {
  const router = useRouter();
  const isDesktopViewport = useMediaQuery(LIST_MODE_DESKTOP_MQ);
  const { params, replaceParams, mode } = useMetricCategorySearchState(initialParams);
  const isPages = mode === "pages";

  const [searchValue, setSearchValue] = useState(() => params.q ?? "");
  const debouncedSearch = useDebouncedValue(searchValue, 350);

  const limit = params.limit ?? PAGE_SIZE;
  const sortParam = params.sort ?? DEFAULT_METRIC_CATEGORY_SORT;
  const { field: sortField, dir: sortDir } = useMemo(() => parseSort(sortParam), [sortParam]);

  const queryParams = useMemo(() => {
    const base: {
      limit: number;
      sort: typeof sortParam;
      q?: string;
    } = { limit, sort: sortParam };
    if (params.q) base.q = params.q;
    return base;
  }, [limit, sortParam, params.q]);

  const infinite = useMetricCategoryListCursorInfinite({ ...queryParams, enabled: !isPages });
  const pages = useMetricCategoryListCursorPagination({
    ...queryParams,
    page: params.page,
    enabled: isPages,
  });

  useEffect(() => {
    const nextQ = debouncedSearch.trim();
    if ((params.q ?? "") === nextQ) return;
    replaceParams({ ...params, q: nextQ, page: 1 });
  }, [debouncedSearch, params, replaceParams]);

  const handleParamsChange = useCallback(
    (next: Partial<MetricCategoryListSearchParams>) => {
      replaceParams({ ...params, ...next });
    },
    [params, replaceParams],
  );

  const handleModeChange = useCallback(
    (nextMode: "pages" | "scroll") => {
      handleParamsChange({ mode: nextMode, page: 1 });
    },
    [handleParamsChange],
  );

  const onColumnSort = useMemo(
    () =>
      makeOnColumnSort(isSortableColumn, nextSortForColumn, (updater) => {
        const nextSort = updater(sortParam);
        handleParamsChange({ sort: nextSort, page: 1 });
      }),
    [handleParamsChange, sortParam],
  );

  const handlePageChange = useCallback(
    (nextPage: number) => {
      pages.setPage(nextPage);
      handleParamsChange({ page: nextPage });
    },
    [handleParamsChange, pages],
  );

  const handleRowClick = useCallback(
    (category: MetricCategoryVM) => {
      const returnParams = encodeCategoryReturnParams(params);
      router.push(metricCategoryRoutes.detail(category.id, { returnParams }));
    },
    [params, router],
  );

  const { deleteMetricCategory } = useDeleteMetricCategory();
  const deleteCategoryAsync = useCallback(
    async (category: MetricCategoryVM) => {
      try {
        await deleteMetricCategory(category.id);
      } catch (error) {
        console.error("Error deleting metric category:", error);
      }
    },
    [deleteMetricCategory],
  );

  const handleDeleteClick = useCallback(
    (category: MetricCategoryVM) => {
      void deleteCategoryAsync(category);
    },
    [deleteCategoryAsync],
  );

  const {
    createCategoryDummy,
    isPending: isCreatingDummy,
    error: createDummyError,
  } = useCreateMetricCategoryDummy();

  const dummyMetricAsync = useCallback(async () => {
    if (!isDummyActionsEnabled) return;
    try {
      await createCategoryDummy({ count: 5 });
    } catch (error) {
      console.error("Mutation error:", error);
    }
  }, [createCategoryDummy]);

  const handleDummyCreateClick = useCallback(() => {
    void dummyMetricAsync();
  }, [dummyMetricAsync]);

  const handleAddCategory = useCallback(() => {
    router.push(metricCategoryRoutes.modal.new());
  }, [router]);

  // The dialog returns focus to where it was, and the empty list's button is gone once something is
  // saved, so this hands focus to the button above the list first (#330).
  const createButtonRef = useRef<HTMLButtonElement>(null);
  const handleCreateFirst = useCallback(() => {
    createButtonRef.current?.focus();
    handleAddCategory();
  }, [handleAddCategory]);

  const handleEditCategory = useCallback(
    (category: MetricCategoryVM) => {
      router.push(metricCategoryRoutes.modal.edit(category.id));
    },
    [router],
  );

  const list = isPages ? pages : infinite;
  const status = listStatus(list);
  const errorMsg = useMemo(
    () => (createDummyError ? handleApiError(createDummyError).join(", ") : ""),
    [createDummyError],
  );

  const pageTitle = (
    <CardHeader className="gap-0">
      <p className="text-sm font-medium text-ink-tertiary">Library</p>
      <CardTitle as="h1" className="text-h3">
        My Categories
      </CardTitle>
    </CardHeader>
  );

  const header = (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        {pageTitle}
        <ListModeToggle
          value={mode}
          onChange={handleModeChange}
          className="self-start sm:self-auto"
        />
      </div>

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
          placeholder="Search by name…"
          className="flex-1"
        />

        <div className="flex flex-wrap gap-2">
          {isDummyActionsEnabled ? (
            <Button variant="secondary" onClick={handleDummyCreateClick} aria-label="Add Dummy">
              {isCreatingDummy ? "Saving..." : "Add Dummy"}
            </Button>
          ) : null}

          <Button ref={createButtonRef} onClick={handleAddCategory} aria-label="Create Category">
            + Create Category
          </Button>
        </div>
      </div>

      {errorMsg ? (
        <p role="alert" className="text-xs text-status-error sm:text-sm">
          {errorMsg}
        </p>
      ) : null}
    </div>
  );

  // The list shows the table or the cards by CSS at `sm`; the chips sort the cards, so they hide
  // with them (ADR-0035). They were shown below 1024 px, beside the table on a tablet.
  const renderMobileSortControls = () => (
    <SortChipGroup
      sortBy={sortField as keyof MetricCategoryVM}
      sortOrder={sortDir}
      onSort={(key) => onColumnSort(String(key))}
      columns={mobileColumns}
      className="w-full sm:hidden"
    />
  );

  const paginatedSection = (
    <section className="flex flex-col gap-4">
      {renderMobileSortControls()}

      <OutdatedRows isOutdated={pages.isPlaceholderData}>
        <MetricCategoryTable
          categories={pages.items}
          sortBy={sortField}
          sortOrder={sortDir}
          onSort={(col) => onColumnSort(String(col))}
          onEdit={handleEditCategory}
          onDelete={handleDeleteClick}
          onRowClick={handleRowClick}
        />
      </OutdatedRows>
    </section>
  );

  const infiniteSection = (
    <section className="flex flex-col gap-4">
      {renderMobileSortControls()}

      <MetricCategoryTable
        categories={infinite.items}
        sortBy={sortField}
        sortOrder={sortDir}
        onSort={(col) => onColumnSort(String(col))}
        onEdit={handleEditCategory}
        onDelete={handleDeleteClick}
        onRowClick={handleRowClick}
      />

      {infinite.hasNextPage ? (
        <div className="my-2 flex flex-col items-center gap-2">
          {infinite.isFetchNextPageError && !infinite.isFetchingNextPage ? (
            <ErrorMessage message="Couldn't load more. Try again." className="w-auto" />
          ) : null}
          <Button
            variant="primary"
            onClick={() => void infinite.fetchNextPage()}
            aria-label="Load more metric categories"
            disabled={infinite.isFetchingNextPage}
          >
            {infinite.isFetchingNextPage ? "Loading..." : "Load more"}
          </Button>
        </div>
      ) : null}

      <div className="sr-only" aria-live="polite">
        {infinite.isFetchingNextPage ? "Loading more categories" : ""}
      </div>
    </section>
  );

  const content = (
    <div className="flex flex-col gap-6">
      {header}

      <div className="flex flex-col gap-4">
        {status === "loading" ? (
          <SkeletonLoader count={8} itemClassName="h-10" />
        ) : status === "error" ? (
          <ErrorPanel
            title="Your categories couldn't be loaded"
            message={handleApiError(list.error).join(", ")}
            onRetry={() => void list.refetch()}
          />
        ) : status === "empty" && params.q ? (
          <NoSearchResults items="categories" query={params.q} />
        ) : status === "empty" ? (
          <EmptyDataIndicator
            title="No categories yet"
            description="Create a category to organize your metrics."
            tooltip="Categories help keep related metrics grouped."
            action={<Button onClick={handleCreateFirst}>Create your first category</Button>}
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
    </div>
  );

  return (
    <div className="mx-auto w-full">
      {isDesktopViewport ? (
        <Card size="sm" variant="primary" className="flex flex-col gap-6">
          {content}
        </Card>
      ) : (
        <div className="flex flex-col gap-6">{content}</div>
      )}
    </div>
  );
};

export default MetricCategoriesPageClient;
