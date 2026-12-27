import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import { currentPath, currentSearch, goTo } from "@/src/test-utils/movable-navigation";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

import type { ListCase } from "./four-lists";
import { LISTS, openList } from "./four-lists";

// A list stays on screen behind a dialog that has an address of its own (#409, ADR-0084). It read
// its search, sort and page from the dialog's address, and then put its own back in the bar.
// `cypress/e2e/stack/dialog-over-a-list.cy.ts` checks the same with the real router.
jest.mock("next/navigation", () => jest.requireActual("@/src/test-utils/movable-navigation"));

/** The wait after the last key before a list searches, and then some. */
const AFTER_SEARCH_WAIT = 400;
const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

/** Answers with one row on each page, and keeps what was asked for. */
const backend = ({ endpoint, rows }: ListCase) => {
  const requests: URLSearchParams[] = [];
  server.use(
    http.get(endpoint, ({ request }) => {
      const params = new URL(request.url).searchParams;
      requests.push(params);
      const isSecondPage = params.get("after") === "cursor-2";
      return HttpResponse.json({
        status: "success",
        message: "ok",
        data: {
          items: [rows[isSecondPage ? 1 : 0]],
          nextCursor: isSecondPage ? null : "cursor-2",
          sort: params.get("sort"),
          limit: 1,
          totalCount: 2,
        },
      });
    }),
  );
  return requests;
};

const expectRow = (text: string) =>
  waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));

describe.each(LISTS)("A list behind a dialog: $list", (listCase) => {
  const { path, texts, render } = listCase;
  const dialog = `${path}/new`;
  const address = { mode: "pages", limit: "1", page: "2", q: "7", sort: "createdAt" };
  const search = new URLSearchParams(address);

  it("leaves the dialog its address, and stays as it was", async () => {
    const requests = backend(listCase);
    const { container } = openList(listCase, address);
    await expectRow(texts[1]);
    const asked = requests.length;

    act(() => goTo(dialog));
    await wait(AFTER_SEARCH_WAIT);

    expect(currentPath()).toBe(dialog);
    expect(currentSearch().toString()).toBe("");
    expect(screen.getAllByText(texts[1]).length).toBeGreaterThan(0);
    expect(screen.queryByText(texts[0])).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("7");
    expect(screen.getByRole("button", { name: "Go to page 2" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(requests).toHaveLength(asked);
    expect(await axe(container)).toHaveNoViolations();

    act(() => goTo(`${path}?${search.toString()}`));
    await wait(AFTER_SEARCH_WAIT);

    expect(Object.fromEntries(currentSearch())).toEqual(address);
    expect(screen.getAllByText(texts[1]).length).toBeGreaterThan(0);
    expect(requests).toHaveLength(asked);
  });

  // The browser can go forward to a dialog from further away than its page.
  it("shows what the server read from its address when it first shows behind a dialog", async () => {
    backend(listCase);
    goTo(dialog);
    renderWithProviders(render(search));
    await expectRow(texts[1]);
    await wait(AFTER_SEARCH_WAIT);

    expect(screen.getByRole("searchbox")).toHaveValue("7");
    expect(currentPath()).toBe(dialog);

    act(() => goTo(`${path}?${search.toString()}`));
    await wait(AFTER_SEARCH_WAIT);

    expect(Object.fromEntries(currentSearch())).toEqual(address);
    expect(screen.getAllByText(texts[1]).length).toBeGreaterThan(0);
  });

  it("does a search that was typed just before the dialog opened once it is closed", async () => {
    const requests = backend(listCase);
    openList(listCase, { mode: "pages", sort: "createdAt" });
    await expectRow(texts[0]);
    requests.length = 0;

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "7" } });
    act(() => goTo(dialog));
    await wait(AFTER_SEARCH_WAIT);
    expect(currentPath()).toBe(dialog);
    expect(requests).toHaveLength(0);

    act(() => goTo(`${path}?mode=pages&sort=createdAt`));

    await waitFor(() => expect(currentSearch().get("q")).toBe("7"));
    expect(currentPath()).toBe(path);
    await waitFor(() => expect(requests.at(-1)?.get("q")).toBe("7"));
  });
});
