"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef } from "react";

import { KeepHeight } from "@/components/ui/KeepHeight";
import { OutdatedRows } from "@/components/ui/OutdatedRows";
import LogTable from "@/features/metric-logs/components/LogTable";
import { mobileColumns } from "@/features/metric-logs/components/table-config";
import {
  useCreateMetricLogDummy,
  useDeleteMetricLog,
  useMetricLogListCursorPage,
} from "@/features/metric-logs/hooks";
import type { MetricLogListSearchParams } from "@/features/metric-logs/listSearchParams";
import {
  DEFAULT_METRIC_LOG_SORT,
  isSortableColumn,
  nextSortForColumn,
  parseSort,
} from "@/features/metric-logs/sort";
import { useMetricLogSearchState } from "@/features/metric-logs/useMetricLogSearchState";
import type { MetricLogVM } from "@/features/metric-logs/view-models";
import { useListSearch } from "@/hooks/useListSearch";
import { isDummyActionsEnabled } from "@/lib/env";
import { metricRoutes } from "@/lib/routes";
import { closeError, showError } from "@/lib/show-error";
import { makeOnColumnSort } from "@/lib/sort/makeOnColumnSort";
import { handleApiError } from "@/services/api/handleApiError";
import { refusalMessage } from "@/services/api/refusalMessage";
import { Button } from "@/ui/Button";
import { Card, CardHeader, CardTitle } from "@/ui/Card";
import { EmptyDataIndicator } from "@/ui/EmptyDataIndicator";
import { ErrorPanel } from "@/ui/ErrorPanel";
import { NoSearchResults } from "@/ui/NoSearchResults";
import { Pagination } from "@/ui/Pagination";
import { SearchInput } from "@/ui/SearchInput";
import { SkeletonLoader } from "@/ui/SkeletonLoader";
import { SortChipGroup } from "@/ui/SortChipGroup";
import { listStatus } from "@/utils/list-status";

import { useMetricDetail } from "../../_components/MetricDetailContext";

const DEFAULT_PAGE_SIZE = 50;

type MetricLogsClientProps = {
  initialParams: MetricLogListSearchParams;
};

const MetricLogsClient = ({ initialParams }: MetricLogsClientProps) => {
  const router = useRouter();
  const { metricId } = useMetricDetail();
  const { params, replaceParams } = useMetricLogSearchState(metricId, initialParams);

  const limit = params.limit ?? DEFAULT_PAGE_SIZE;
  const sortParam = params.sort ?? DEFAULT_METRIC_LOG_SORT;
  const { field: sortField, dir: sortDir } = useMemo(() => parseSort(sortParam), [sortParam]);

  const queryParams = useMemo(() => {
    const base: {
      limit: number;
      sort: typeof sortParam;
      q?: string;
      filter: { metricId: string };
    } = {
      limit,
      sort: sortParam,
      filter: { metricId },
    };

    if (params.q) base.q = params.q;
    return base;
  }, [limit, sortParam, params.q, metricId]);

  const pages = useMetricLogListCursorPage({ ...queryParams, page: params.page, enabled: true });

  const handleParamsChange = useCallback(
    (next: Partial<MetricLogListSearchParams>) => {
      replaceParams({ ...params, ...next });
    },
    [params, replaceParams],
  );

  const handleSearch = useCallback(
    (q: string) => handleParamsChange({ q, page: 1 }),
    [handleParamsChange],
  );
  const [searchText, setSearchText] = useListSearch(params.q, handleSearch);

  const onColumnSort = useMemo(
    () =>
      makeOnColumnSort(isSortableColumn, nextSortForColumn, (column) => {
        if (!isSortableColumn(column)) return;
        const nextSort = nextSortForColumn(sortParam, column);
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

  const baseLogsPath = metricRoutes.logs(metricId);

  const handleAddLogClick = useCallback(() => {
    router.push(`${baseLogsPath}/new`);
  }, [baseLogsPath, router]);

  // The dialog returns focus to where it was, and the empty list's button is gone once something is
  // saved, so this hands focus to the button above the list first (#330).
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const handleAddFirst = useCallback(() => {
    addButtonRef.current?.focus();
    handleAddLogClick();
  }, [handleAddLogClick]);

  const handleEditLogClick = useCallback(
    (log: MetricLogVM) => {
      router.push(`${baseLogsPath}/${log.id}`);
    },
    [baseLogsPath, router],
  );

  const { deleteMetricLog } = useDeleteMetricLog();
  const deleteLogAsync = useCallback(
    async (log: MetricLogVM) => {
      closeError(log.id);
      try {
        await deleteMetricLog({ logId: log.id, metricId });
      } catch (error) {
        showError(refusalMessage(error, { what: "The log", done: "deleted" }), log.id);
      }
    },
    [deleteMetricLog, metricId],
  );

  const handleDeleteClick = useCallback(
    (log: MetricLogVM) => {
      void deleteLogAsync(log);
    },
    [deleteLogAsync],
  );

  const {
    createMetricLogDummy,
    isPending: isCreatingDummy,
    isLate: isDummyLate,
    error: createDummyError,
  } = useCreateMetricLogDummy();
  const dummyLogAsync = useCallback(async () => {
    if (!isDummyActionsEnabled) return;
    try {
      await createMetricLogDummy({ count: 5, metricId });
    } catch {
      // Shown through `createDummyError`.
    }
  }, [createMetricLogDummy, metricId]);

  const handleDummyCreateClick = useCallback(() => {
    void dummyLogAsync();
  }, [dummyLogAsync]);

  const dummyErrorMsg = useMemo(
    () => (createDummyError ? handleApiError(createDummyError).join(", ") : ""),
    [createDummyError],
  );

  const status = listStatus(pages);

  return (
    <Card className="metric-tab-card">
      <CardHeader className="flex w-full flex-row flex-wrap items-center justify-between gap-y-4">
        <section className="flex flex-row items-center gap-4">
          <CardTitle className="text-h3">Logs</CardTitle>
          {isDummyActionsEnabled ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleDummyCreateClick}
              loading={isCreatingDummy}
            >
              {isCreatingDummy ? "Saving..." : "Generate Dummy"}
            </Button>
          ) : null}
        </section>

        {/* The search keeps room for its placeholder, so on a narrow phone the button wraps. */}
        <section className="flex flex-row flex-wrap items-center gap-4">
          <SearchInput
            value={searchText}
            onChange={setSearchText}
            isLoading={pages.isFetching ? !!pages.items.length : undefined}
            aria-label="Search by value"
            placeholder="Search by value…"
            className="min-w-44 flex-1"
          />
          <Button
            ref={addButtonRef}
            variant="primary"
            onClick={handleAddLogClick}
            aria-label="Create New Log"
          >
            Add Logs
          </Button>
        </section>
      </CardHeader>

      {dummyErrorMsg ? (
        <p role="alert" className="text-sm text-status-error">
          {dummyErrorMsg}
        </p>
      ) : null}
      {isDummyLate ? (
        <p role="status" className="text-sm text-ink-secondary">
          The logs aren&apos;t there yet. Load the page again in a moment.
        </p>
      ) : null}

      <KeepHeight isLoading={status === "loading"} className="gap-5">
        {status === "loading" ? (
          <SkeletonLoader count={3} itemClassName="h-10" />
        ) : status === "error" ? (
          <ErrorPanel
            title="This metric's logs couldn't be loaded"
            message={handleApiError(pages.error).join(", ")}
            onRetry={() => void pages.refetch()}
            headingLevel={3}
          />
        ) : status === "empty" && params.q ? (
          <NoSearchResults items="logs" query={params.q} />
        ) : status === "empty" ? (
          <EmptyDataIndicator
            title="No logs yet"
            description="Log a value to start this metric's chart."
            action={<Button onClick={handleAddFirst}>Add your first log</Button>}
          />
        ) : (
          <>
            <SortChipGroup
              sortBy={sortField as keyof MetricLogVM}
              sortOrder={sortDir}
              onSort={(key) => onColumnSort(String(key))}
              columns={mobileColumns}
              className="w-full"
            />

            <OutdatedRows isOutdated={pages.isPlaceholderData}>
              <LogTable
                logs={pages.items}
                sortBy={sortField}
                sortOrder={sortDir}
                onSort={(col) => onColumnSort(String(col))}
                onEdit={handleEditLogClick}
                onDelete={handleDeleteClick}
                // Desktop's only way into a log: LogDesktopTable renders no
                // per-row edit control, so without this the row is inert and
                // editing is reachable on mobile and by URL but nowhere else.
                onRowClick={handleEditLogClick}
              />
            </OutdatedRows>
          </>
        )}
      </KeepHeight>

      {/* Outside the rows, so that it keeps focus, and a way back, when a later page fails. */}
      {status === "filled" || (status !== "empty" && pages.canPrev) ? (
        <Pagination
          page={pages.page}
          pageSize={limit}
          total={pages.totalCount}
          onChange={handlePageChange}
          canPrev={pages.canPrev}
          canNext={pages.canNext}
          className="mt-auto"
        />
      ) : null}
    </Card>
  );
};

export default MetricLogsClient;
