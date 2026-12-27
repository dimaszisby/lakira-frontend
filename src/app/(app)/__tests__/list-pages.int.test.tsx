import { QueryClient } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import { currentSearch, goTo } from "@/src/test-utils/movable-navigation";
import { server } from "@/src/test-utils/msw/server";

import type { ListCase } from "./four-lists";
import { LISTS, openList } from "./four-lists";

// Every page of a list shows its own rows (#358). The backend can only be asked for the page after
// a known row, so a list that guessed where a page starts showed another page's rows under its
// number. The rule itself is tested in `src/lib/cursor/__tests__`; this is what a user sees.
jest.mock("next/navigation", () => jest.requireActual("@/src/test-utils/movable-navigation"));

const NEXT = "Next page";
const ONE_ROW = { mode: "pages", limit: "1" };

const button = (name: string) => screen.getByRole("button", { name });
const pageButton = (page: number) => button(`Go to page ${page}`);

/** A backend that pages as the real one does: `after` is the last row that the page before read. */
const backend = ({ endpoint, rows }: ListCase) => {
  const state = {
    rows: [...rows],
    requests: [] as (string | null)[],
    /** What the latest request searched for. */
    search: null as string | null,
    /** The answers wait for this, so that a test can press a button before they come. */
    held: Promise.resolve(),
  };
  server.use(
    http.get(endpoint, async ({ request }) => {
      const params = new URL(request.url).searchParams;
      const after = params.get("after");
      const limit = Number(params.get("limit"));
      state.requests.push(after);
      state.search = params.get("q");
      await state.held;
      const all = state.rows as { id: string }[];
      const start = after ? all.findIndex(({ id }) => id > after) : 0;
      const items = start < 0 ? [] : all.slice(start, start + limit);
      const last = items.at(-1);
      return HttpResponse.json({
        status: "success",
        message: "ok",
        data: {
          items,
          nextCursor: last && last !== all.at(-1) ? last.id : undefined,
          sort: "-createdAt",
          limit,
          totalCount: all.length,
        },
      });
    }),
  );
  return state;
};

describe.each(LISTS)("The pages of a list: $list", (listCase) => {
  const { path, texts, untrue } = listCase;

  /** The page number that is marked as open, with that page's row and no other. */
  const expectPage = async (page: number) => {
    await waitFor(() => {
      expect(pageButton(page)).toHaveAttribute("aria-current", "page");
      const shown = texts.filter((text) => screen.queryAllByText(text).length > 0);
      expect(shown).toEqual([texts[page - 1]]);
    });
  };

  /** One page at a time, waiting for each. */
  const pressNextTo = async (user: ReturnType<typeof userEvent.setup>, page: number) => {
    await expectPage(1);
    for (let next = 2; next <= page; next++) {
      await user.click(button(NEXT));
      await expectPage(next);
    }
  };

  it("shows each page's own rows when Next is pressed twice quickly", async () => {
    const user = userEvent.setup();
    const state = backend(listCase);
    const { container } = openList(listCase, ONE_ROW);
    await expectPage(1);

    let answer = () => {};
    state.held = new Promise((resolve) => {
      answer = resolve;
    });
    await user.click(button(NEXT));
    await user.click(button(NEXT));
    answer();
    await expectPage(3);

    await user.click(button(NEXT));
    await expectPage(4);
    expect(await axe(container)).toHaveNoViolations();
  });

  // A browser drops the focus of a button that becomes `disabled`, which jsdom does not, so this
  // checks that none does. `cypress/e2e/stack/list-pages.cy.ts` checks the focus itself (#360).
  it("keeps the focus on the button that was pressed", async () => {
    const user = userEvent.setup();
    const { requests } = backend(listCase);
    openList(listCase, ONE_ROW);
    await expectPage(1);

    const pressed = [
      { name: "Go to page 4", opens: 4 },
      { name: NEXT, opens: 4 },
      { name: "Go to page 1", opens: 1 },
      { name: "Previous page", opens: 1 },
    ];
    for (const { name, opens } of pressed) {
      act(() => button(name).focus());
      await user.keyboard("{Enter}");
      await expectPage(opens);
      expect(button(name)).toHaveFocus();
      expect(button(name)).toBeEnabled();
      expect(button(name)).toHaveAttribute("aria-disabled", "true");
    }
    // Next on the last page and Previous on the first did nothing.
    expect(requests).toHaveLength(4);
  });

  it("opens the page whose number is pressed", async () => {
    const user = userEvent.setup();
    const { requests } = backend(listCase);
    openList(listCase, ONE_ROW);
    await expectPage(1);

    await user.click(pageButton(4));
    await expectPage(4);
    expect(currentSearch().get("page")).toBe("4");

    // The pages on the way were loaded once, and are kept.
    await user.click(pageButton(2));
    await expectPage(2);
    expect(requests).toHaveLength(4);
  });

  it("opens on the address's page, and can leave it", async () => {
    const user = userEvent.setup();
    backend(listCase);
    openList(listCase, { ...ONE_ROW, page: "3" });
    await expectPage(3);

    await user.click(pageButton(1));
    await expectPage(1);

    await user.click(pageButton(3));
    await expectPage(3);
    act(() => goTo(`${path}?mode=pages&limit=1`));
    await expectPage(1);
  });

  it("starts again at page 1 when the search changes, and asks for nothing else", async () => {
    const user = userEvent.setup();
    const { requests } = backend(listCase);
    openList(listCase, ONE_ROW);
    await pressNextTo(user, 3);
    requests.length = 0;

    await user.type(screen.getByRole("searchbox"), "7");
    await waitFor(() => expect(currentSearch().get("q")).toBe("7"));

    await expectPage(1);
    expect(requests).toEqual([null]);
  });

  it("forgets the address's search and page once they are cleared", async () => {
    const user = userEvent.setup();
    const state = backend(listCase);
    openList(listCase, { ...ONE_ROW, q: "7", page: "2" });
    await expectPage(2);

    await user.click(button("Clear search"));

    await waitFor(() => expect(currentSearch().get("q")).toBeNull());
    await expectPage(1);
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(state.search).toBeNull();
  });

  it("goes to the last page there is when the open one is gone", async () => {
    const user = userEvent.setup();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const state = backend(listCase);
    openList(listCase, ONE_ROW, { queryClient });
    await pressNextTo(user, 4);

    state.rows.pop();
    await act(() => queryClient.invalidateQueries());

    await expectPage(3);
    expect(screen.queryByText(untrue)).not.toBeInTheDocument();
  });
});
