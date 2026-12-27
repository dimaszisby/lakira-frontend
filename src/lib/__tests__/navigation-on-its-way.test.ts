import {
  forgetNavigation,
  isNavigationOnItsWay,
  noteNavigation,
  onPageReopened,
} from "../navigation-on-its-way";

const LIST = "/metrics?q=pulse";
const DIALOG = "/metrics/new";

const moveTo = (href: string) => window.history.replaceState(null, "", href);

describe("navigation-on-its-way", () => {
  beforeEach(() => {
    forgetNavigation();
    moveTo(LIST);
  });

  it("has none before one starts", () => {
    expect(isNavigationOnItsWay()).toBe(false);
  });

  it.each([
    ["another page", DIALOG],
    ["another query of the same page", "/metrics"],
    ["another query, as a relative address", "?q=sleep"],
  ])("has one until the address moves when it leads to %s", (_, href) => {
    noteNavigation(href, "push");
    expect(isNavigationOnItsWay()).toBe(true);

    moveTo(href);
    expect(isNavigationOnItsWay()).toBe(false);
  });

  it("has none when it leads to the address the browser is at", () => {
    // A press on the link of the open page. Back and Forward too, whose address has moved already.
    noteNavigation(LIST, "push");
    expect(isNavigationOnItsWay()).toBe(false);

    noteNavigation(window.location.href, "traverse");
    expect(isNavigationOnItsWay()).toBe(false);
  });

  it("has none when Back ends one that was still loading", () => {
    noteNavigation(DIALOG, "push");
    moveTo("/dashboard");
    noteNavigation(window.location.href, "traverse");

    moveTo(LIST);
    expect(isNavigationOnItsWay()).toBe(false);
  });

  it("has one still when the user goes to another part of the page", () => {
    noteNavigation(DIALOG, "push");
    moveTo(`${LIST}#main`);

    expect(isNavigationOnItsWay()).toBe(true);
  });

  it("tells of a press on a link to the open page, and of nothing else", () => {
    const listener = jest.fn();
    const stop = onPageReopened(listener);

    noteNavigation(DIALOG, "push");
    noteNavigation("/metrics?q=sleep", "replace");
    noteNavigation(LIST, "traverse");
    expect(listener).not.toHaveBeenCalled();

    noteNavigation("/metrics", "push");
    noteNavigation(LIST, "push");
    expect(listener).toHaveBeenCalledTimes(2);

    stop();
    noteNavigation("/metrics", "push");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("has none once it is forgotten", () => {
    noteNavigation(DIALOG, "push");
    forgetNavigation();

    expect(isNavigationOnItsWay()).toBe(false);
  });
});
