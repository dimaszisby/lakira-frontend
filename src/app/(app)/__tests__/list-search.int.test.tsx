import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import {
  arrive,
  currentPath,
  currentSearch,
  goTo,
  startGoingTo,
} from "@/src/test-utils/movable-navigation";
import { server } from "@/src/test-utils/msw/server";

import type { ListCase } from "./four-lists";
import { LISTS, openList } from "./four-lists";

// The field of a list kept its own text. It put that back in the address when a link led to the list
// without a search (#416), and cancelled a dialog that was still loading (#414). ADR-0085.
// `cypress/e2e/stack/list-search.cy.ts` checks the same with the real router.
jest.mock("next/navigation", () => jest.requireActual("@/src/test-utils/movable-navigation"));

/** The wait after the last key before a list searches, and then some. */
const AFTER_SEARCH_WAIT = 400;
const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
const field = () => screen.getByRole("searchbox");

/** Finds the first row for any search, and has two without one. */
const backend = ({ endpoint, rows }: ListCase) => {
  server.use(
    http.get(endpoint, ({ request }) => {
      const params = new URL(request.url).searchParams;
      const items = params.get("q") ? [rows[0]] : [rows[0], rows[1]];
      return HttpResponse.json({
        status: "success",
        message: "ok",
        data: {
          items,
          nextCursor: null,
          sort: params.get("sort"),
          limit: 20,
          totalCount: items.length,
        },
      });
    }),
  );
};

describe.each(LISTS)("The search of a list: $list", (listCase) => {
  const { path, texts } = listCase;

  const expectFound = () =>
    waitFor(() => {
      expect(screen.getAllByText(texts[0]).length).toBeGreaterThan(0);
      expect(screen.queryByText(texts[1])).not.toBeInTheDocument();
    });
  const expectAll = () =>
    waitFor(() => expect(screen.getAllByText(texts[1]).length).toBeGreaterThan(0));

  it("follows a link to the list, and Back, after a search that was typed", async () => {
    backend(listCase);
    const { container } = openList(listCase, { mode: "pages", sort: "createdAt" });
    await expectAll();
    fireEvent.change(field(), { target: { value: "7" } });
    await waitFor(() => expect(currentSearch().get("q")).toBe("7"));
    await expectFound();
    const searched = currentSearch().toString();
    expect(searched).toContain("sort=createdAt");

    act(() => goTo(path));
    await wait(AFTER_SEARCH_WAIT);

    expect(field()).toHaveValue("");
    expect(currentSearch().toString()).toBe("");
    await expectAll();
    expect(await axe(container)).toHaveNoViolations();

    act(() => goTo(`${path}?${searched}`));
    await wait(AFTER_SEARCH_WAIT);

    expect(field()).toHaveValue("7");
    expect(currentSearch().toString()).toBe(searched);
    await expectFound();
  });

  it("opens afresh when its link is pressed before the search is done", async () => {
    backend(listCase);
    openList(listCase, { mode: "pages", sort: "createdAt" });
    await expectAll();

    fireEvent.change(field(), { target: { value: "7" } });
    act(() => startGoingTo(path));
    await wait(AFTER_SEARCH_WAIT);
    act(() => arrive());
    await wait(AFTER_SEARCH_WAIT);

    expect(field()).toHaveValue("");
    expect(currentSearch().toString()).toBe("");
    await expectAll();
  });

  it("does not cancel a dialog that is pressed right after typing, and searches after it", async () => {
    const dialog = `${path}/new`;
    backend(listCase);
    openList(listCase, { mode: "pages" });
    await expectAll();

    fireEvent.change(field(), { target: { value: "7" } });
    act(() => startGoingTo(dialog));
    await wait(AFTER_SEARCH_WAIT);
    expect(currentSearch().get("q")).toBeNull();

    act(() => arrive());
    await wait(AFTER_SEARCH_WAIT);
    expect(currentPath()).toBe(dialog);
    expect(field()).toHaveValue("7");

    act(() => goTo(`${path}?mode=pages`));

    await waitFor(() => expect(currentSearch().get("q")).toBe("7"));
    expect(currentPath()).toBe(path);
    await expectFound();
  });
});
