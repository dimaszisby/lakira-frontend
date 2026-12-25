import type { QueryClient, QueryKey, UseQueryOptions } from "@tanstack/react-query";
import { hashKey, keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import type { CursorPageLike } from "@/generics/cursor/types";
import { computeTotalPages } from "@/utils/cursor/page-map";

import { useCursorPager } from "./useCursorPager";

type PageSource<TPage> = {
  /** The cache key of one page of this list. */
  keyOf: (page: number) => QueryKey;
  /** Asks for the rows after a cursor, or for the first rows without one. */
  load: (after: string | undefined) => Promise<TPage>;
};

/**
 * Loads one page. The backend can only be asked for the rows after a cursor, so a page starts where
 * the page before it ends (ADR-0076). The page before comes from the cache; when it is not there,
 * or a change has invalidated it, the pages up to it are loaded first, and kept.
 *
 * `fetchQuery` joins a page that is on its way. Those pages are not retried here, since the query of
 * the page itself is, and that starts this again.
 */
const loadPage = async <TPage extends CursorPageLike<unknown>>(
  client: QueryClient,
  page: number,
  { keyOf, load }: PageSource<TPage>,
): Promise<TPage> => {
  const before = client.getQueryState<TPage>(keyOf(page - 1));
  const isBeforeKnown = before?.data !== undefined && !before.isInvalidated;

  let after: string | undefined;
  for (let number = isBeforeKnown ? page - 1 : 1; number < page; number++) {
    const start = after;
    const previous = await client.fetchQuery({
      queryKey: keyOf(number),
      queryFn: () => load(start),
      staleTime: Infinity,
      retry: false,
    });
    // The list ends before this page, which `useCursorPageQuery` leaves for the last one.
    if (!previous.nextCursor) return { ...previous, items: [] };
    after = previous.nextCursor;
  }
  return load(after);
};

/**
 * A list shown one page at a time, from a backend that pages by cursor. Every list of that kind uses
 * this, and never keeps cursors of its own: that is how a list came to show one page's rows under
 * another page's number (#358).
 */
export function useCursorPageQuery<TPage extends CursorPageLike<unknown>, TItem, TError = Error>({
  keyOf,
  load,
  select,
  page: addressPage,
  limit,
  ...options
}: PageSource<TPage> & {
  select: (page: TPage) => CursorPageLike<TItem>;
  /** The page the address names. */
  page?: number;
  limit: number;
} & Pick<UseQueryOptions<TPage, TError>, "enabled" | "retry">) {
  const { page, setPage } = useCursorPager(hashKey(keyOf(1)), addressPage);

  const query = useQuery<TPage, TError, CursorPageLike<TItem>>({
    ...options,
    queryKey: keyOf(page),
    queryFn: ({ client }) => loadPage(client, page, { keyOf, load }),
    select,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const { data, isPlaceholderData, isFetching } = query;
  const items = useMemo(() => data?.items ?? [], [data?.items]);
  const totalCount = data?.totalCount ?? undefined;
  const totalPages = computeTotalPages(totalCount, limit);

  // No rows after page 1 means that this page is gone, or never was: go to the last one there is.
  const isSettled = data !== undefined && !isPlaceholderData && !isFetching;
  if (isSettled && page > 1 && items.length === 0) setPage(Math.min(page - 1, totalPages ?? 1));

  // A page that failed to load has no data, and then what comes after it is not known either.
  const hasNext = totalPages === undefined ? Boolean(data?.nextCursor) : page < totalPages;

  return {
    items,
    page,
    setPage,
    isPending: query.isPending,
    isFetching,
    isError: query.isError,
    /** The rows are still those of the page, sort or search before this one. */
    isPlaceholderData,
    error: query.error,
    refetch: query.refetch,
    totalCount,
    totalPages,
    canPrev: page > 1,
    canNext: data !== undefined && hasNext,
  };
}
