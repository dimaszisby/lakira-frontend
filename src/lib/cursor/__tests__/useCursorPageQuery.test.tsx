import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

import { useCursorPageQuery } from "../useCursorPageQuery";

// A backend as the real one: it is asked for the rows after a row, never for a page. Rows are
// numbers in order, so a row's place is easy to read: with two on a page, page 3 is 5 and 6.
const backendOf = (count: number) => {
  const backend = {
    rows: Array.from({ length: count }, (_, index) => index + 1),
    /** The cursor of every request, where "start" is the first page's. */
    requests: [] as string[],
    /** The cursors that are refused, for as long as they are listed. */
    refused: [] as string[],
    /** The answers wait for this. */
    held: Promise.resolve(),
    hold: () => {
      let answer = () => {};
      backend.held = new Promise((resolve) => {
        answer = resolve;
      });
      return () => act(async () => answer());
    },
    load: async (list: string, after: string | undefined) => {
      const cursor = after ?? "start";
      backend.requests.push(list === "a" ? cursor : `${list}:${cursor}`);
      await backend.held;
      if (backend.refused.includes(cursor)) throw new Error(`refused ${cursor}`);
      const rest = backend.rows.filter((row) => row > Number(after ?? Number.NEGATIVE_INFINITY));
      const items = rest.slice(0, 2);
      return {
        items,
        nextCursor: rest.length > 2 ? String(items.at(-1)) : undefined,
        totalCount: backend.rows.length,
      };
    },
  };
  return backend;
};

type Backend = ReturnType<typeof backendOf>;
type Props = { list?: string; page?: number };

const open = (backend: Backend, initialProps: Props = {}, retry: number | false = false) => {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  const hook = renderHook(
    ({ list = "a", page }: Props) =>
      useCursorPageQuery({
        keyOf: (number) => ["rows", list, number],
        load: (after) => backend.load(list, after),
        select: (loaded) => ({ ...loaded, items: loaded.items.map((row) => `row ${row}`) }),
        page,
        limit: 2,
        retry,
      }),
    {
      initialProps,
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  const { result, rerender } = hook;
  return {
    client,
    result,
    rerender,
    goTo: (page: number) => act(() => result.current.setPage(page)),
    expectPage: (page: number, rows: number[]) =>
      waitFor(() => {
        const { isPlaceholderData, isFetching, items } = result.current;
        expect({ page: result.current.page, isPlaceholderData, isFetching, items }).toEqual({
          page,
          isPlaceholderData: false,
          isFetching: false,
          items: rows.map((row) => `row ${row}`),
        });
      }),
  };
};

describe("useCursorPageQuery", () => {
  it("shows the page that was asked for when the one before it is still loading", async () => {
    const backend = backendOf(8);
    const { goTo, expectPage, result } = open(backend);
    await expectPage(1, [1, 2]);

    const answer = backend.hold();
    goTo(2);
    goTo(3);
    expect(result.current).toMatchObject({ page: 3, isPlaceholderData: true, canNext: true });
    await answer();

    await expectPage(3, [5, 6]);
    // Page 2 was joined on its way, not asked for again.
    expect(backend.requests).toEqual(["start", "2", "4"]);
  });

  it("loads the pages on the way to a far one, once", async () => {
    const backend = backendOf(8);
    const { goTo, expectPage, result } = open(backend);
    await expectPage(1, [1, 2]);

    goTo(4);
    await expectPage(4, [7, 8]);
    expect(result.current).toMatchObject({ canPrev: true, canNext: false, totalPages: 4 });
    goTo(3);
    await expectPage(3, [5, 6]);

    expect(backend.requests).toEqual(["start", "2", "4", "6"]);
  });

  it("offers the next page while another one loads over the last page's rows", async () => {
    const backend = backendOf(4);
    const { client, goTo, expectPage, result } = open(backend, { page: 2 });
    await expectPage(2, [3, 4]);
    client.removeQueries({ queryKey: ["rows", "a", 1] });

    const answer = backend.hold();
    goTo(1);
    expect(result.current).toMatchObject({ page: 1, isPlaceholderData: true, canNext: true });
    await answer();
    await expectPage(1, [1, 2]);
  });

  it("opens on the page the address names, and follows it", async () => {
    const { expectPage, goTo, rerender } = open(backendOf(8), { page: 3 });
    await expectPage(3, [5, 6]);

    goTo(4);
    await expectPage(4, [7, 8]);
    rerender({ page: 4 });
    await expectPage(4, [7, 8]);
    rerender({ page: 1 });
    await expectPage(1, [1, 2]);
  });

  it.each([
    [9, "a page after the last one"],
    [2.5, "half a page"],
    [-3, "a page before the first one"],
  ])("opens on a real page when the address names %d, %s", async (page) => {
    const { result } = open(backendOf(4), { page });

    await waitFor(() => expect(result.current.items.length).toBeGreaterThan(0));

    expect(result.current.page).toBe(page > 1 ? 2 : 1);
  });

  it("has one page, and no next one, when there are no rows", async () => {
    const { expectPage, result } = open(backendOf(0), { page: 3 });

    await expectPage(1, []);

    expect(result.current).toMatchObject({ canPrev: false, canNext: false });
  });

  it("starts another list on its first page, and asks for nothing else", async () => {
    const backend = backendOf(8);
    const { goTo, expectPage, rerender } = open(backend);
    await expectPage(1, [1, 2]);
    goTo(3);
    await expectPage(3, [5, 6]);
    backend.requests.length = 0;

    rerender({ list: "b" });

    await expectPage(1, [1, 2]);
    expect(backend.requests).toEqual(["b:start"]);
  });

  it("moves every page along when a row is added before the open one", async () => {
    const backend = backendOf(8);
    const { client, goTo, expectPage } = open(backend);
    await expectPage(1, [1, 2]);
    goTo(3);
    await expectPage(3, [5, 6]);

    backend.rows.unshift(0);
    await act(() => client.invalidateQueries());

    // Nothing is skipped: page 2 ends with 3, and this one starts after it.
    await expectPage(3, [4, 5]);
    goTo(2);
    await expectPage(2, [2, 3]);
  });

  it("goes to the last page there is when a deleted row was the open page's only one", async () => {
    const backend = backendOf(5);
    const { client, goTo, expectPage } = open(backend);
    await expectPage(1, [1, 2]);
    goTo(3);
    await expectPage(3, [5]);

    backend.rows.pop();
    await act(() => client.invalidateQueries());
    await expectPage(2, [3, 4]);

    // And it can be opened again once there is something on it.
    backend.rows.push(5);
    await act(() => client.invalidateQueries());
    await expectPage(2, [3, 4]);
    goTo(3);
    await expectPage(3, [5]);
  });

  it("fails when a page on the way does, and loads both when it is tried again", async () => {
    const backend = backendOf(8);
    const { goTo, expectPage, result } = open(backend);
    await expectPage(1, [1, 2]);

    backend.refused = ["2"];
    goTo(3);
    await waitFor(() => expect(result.current.isError).toBe(true));
    // Where the next page starts is not known, and the way back stays open.
    expect(result.current).toMatchObject({ page: 3, items: [], canPrev: true, canNext: false });

    backend.refused = [];
    await act(() => result.current.refetch());
    await expectPage(3, [5, 6]);
  });

  it("does not retry a page on the way on top of the open page's own retries", async () => {
    const backend = backendOf(8);
    const { goTo, expectPage, result } = open(backend, {}, 2);
    await expectPage(1, [1, 2]);
    backend.requests.length = 0;

    backend.refused = ["2"];
    goTo(3);
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(backend.requests).toEqual(["2", "2", "2"]);
  });
});
