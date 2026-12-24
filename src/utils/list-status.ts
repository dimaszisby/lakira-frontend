/**
 * - `filled`: there are rows to show, whatever a later request is doing.
 * - `loading`: no rows, and no answer yet. A request paused without a connection counts as this: it
 *   is neither fetching nor failed, and it continues by itself once the connection is back.
 * - `error`: no rows, because the request failed.
 * - `empty`: the backend answered, and there are none.
 */
export type ListStatus = "filled" | "loading" | "error" | "empty";

type ListQuery = {
  items: readonly unknown[];
  isPending: boolean;
  isFetching: boolean;
  isError: boolean;
};

/**
 * What a list should show. Having no rows is not enough to call a list empty: it may still be
 * loading, or have failed to load (#343).
 */
export const listStatus = ({ items, isPending, isFetching, isError }: ListQuery): ListStatus => {
  if (items.length > 0) return "filled";
  if (isPending || isFetching) return "loading";
  return isError ? "error" : "empty";
};
