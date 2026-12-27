import { act, renderHook } from "@testing-library/react";

import { forgetNavigation, noteNavigation } from "@/lib/navigation-on-its-way";

import { useListSearch } from "../useListSearch";

const DIALOG = "/metrics/new";
const SEARCH_DELAY_MS = 350;

/** The hook of a list whose address has the search `q`, with what it asked for. */
const openList = (q = "") => {
  const asked: string[] = [];
  const page = () => (next: string) => {
    asked.push(next);
    // As the router does for the list's own navigation.
    noteNavigation(`/metrics?q=${next}`, "replace");
  };
  const view = renderHook((props) => useListSearch(props.q, props.onSearch), {
    initialProps: { q, onSearch: page() },
  });
  return {
    asked,
    text: () => view.result.current[0],
    type: (text: string) => act(() => view.result.current[1](text)),
    /** The address has this search now. The list then has a new function to change it with. */
    arriveAt: (nextQ: string) => view.rerender({ q: nextQ, onSearch: page() }),
  };
};
const wait = (ms = SEARCH_DELAY_MS) => act(() => jest.advanceTimersByTime(ms));

describe("useListSearch", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    window.history.replaceState(null, "", "/metrics");
    forgetNavigation();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("shows the address's search, and asks for nothing", () => {
    const list = openList("pulse");
    wait();

    expect(list.text()).toBe("pulse");
    expect(list.asked).toEqual([]);
  });

  it("asks once, a moment after the last key, without the spaces around it", () => {
    const list = openList();

    list.type("pul");
    wait(SEARCH_DELAY_MS - 1);
    list.type(" pulse ");
    wait(SEARCH_DELAY_MS - 1);
    expect(list.asked).toEqual([]);

    wait(1);
    expect(list.asked).toEqual(["pulse"]);

    list.arriveAt("pulse");
    wait();
    expect(list.text()).toBe(" pulse ");
    expect(list.asked).toEqual(["pulse"]);
  });

  it("asks for everything once it is cleared", () => {
    const list = openList("pulse");

    list.type("");
    expect(list.text()).toBe("");
    wait();

    expect(list.asked).toEqual([""]);
  });

  it("asks for nothing when the text is the address's search again", () => {
    const list = openList("pulse");

    list.type("pulses");
    list.type("pulse");
    wait();

    expect(list.asked).toEqual([]);
  });

  it.each(["", "sleep"])("takes over another search of the address: '%s'", (q) => {
    const list = openList();
    list.type("pulse");
    wait();
    list.arriveAt("pulse");

    list.arriveAt(q);
    wait();

    expect(list.text()).toBe(q);
    expect(list.asked).toEqual(["pulse"]);
  });

  it("takes over the address's search when Back leads to one that was typed before", () => {
    const list = openList();
    list.type("pulse");
    wait();
    list.arriveAt("pulse");
    list.arriveAt("");

    list.arriveAt("pulse");
    wait();

    expect(list.text()).toBe("pulse");
    expect(list.asked).toEqual(["pulse"]);
  });

  it("keeps what is typed while its search before that arrives", () => {
    const list = openList();
    list.type("pul");
    wait();

    list.type("pulse");
    list.arriveAt("pul");
    expect(list.text()).toBe("pulse");
    wait();

    expect(list.asked).toEqual(["pul", "pulse"]);
  });

  it("does not wait for its own search before it asks for the next one", () => {
    const list = openList();
    list.type("pul");
    wait();

    list.type("pulse");
    wait();

    expect(list.asked).toEqual(["pul", "pulse"]);
  });

  it.each([
    ["Back is loading another page", "/dashboard"],
    ["a dialog has just arrived", DIALOG],
    ["the list has just got another sort", "/metrics?sort=name"],
  ])("asks for nothing with what it knew before when %s", (_, address) => {
    const list = openList();
    list.type("pulse");
    wait(SEARCH_DELAY_MS - 1);

    // The bar is ahead of the list, which has not rendered with the new address.
    window.history.replaceState(null, "", address);
    wait();

    expect(list.asked).toEqual([]);
  });

  describe("when the link of the open list is pressed", () => {
    const pressLink = () => act(() => noteNavigation("/metrics", "push"));

    it("forgets what is not searched yet", () => {
      const list = openList();
      list.type("pulse");

      pressLink();
      wait();

      expect(list.text()).toBe("");
      expect(list.asked).toEqual([]);
    });

    it("forgets what waits for a dialog that was on its way", () => {
      const list = openList();
      list.type("pulse");
      noteNavigation(DIALOG, "push");
      wait();

      pressLink();
      wait();

      expect(list.text()).toBe("");
      expect(list.asked).toEqual([]);
    });

    it("forgets the search that is still loading, which the link ends", () => {
      const list = openList();
      list.type("pulse");
      wait();
      expect(list.asked).toEqual(["pulse"]);

      pressLink();
      wait();

      expect(list.text()).toBe("");
      expect(list.asked).toEqual(["pulse"]);
    });
  });

  it("asks after a dialog that was on its way, and not before", () => {
    const list = openList();
    list.type("pulse");
    noteNavigation(DIALOG, "push");
    wait();
    expect(list.text()).toBe("pulse");
    expect(list.asked).toEqual([]);

    // The dialog opens, and Back closes it. The router reports that once the address has moved.
    window.history.replaceState(null, "", DIALOG);
    window.history.replaceState(null, "", "/metrics");
    noteNavigation("/metrics", "traverse");
    list.arriveAt("");
    wait();

    expect(list.asked).toEqual(["pulse"]);
  });
});
