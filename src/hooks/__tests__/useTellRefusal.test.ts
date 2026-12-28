import { renderHook } from "@testing-library/react";

import { forgetNavigation, noteNavigation } from "@/lib/navigation-on-its-way";
import { showError } from "@/lib/show-error";

import { useTellRefusal } from "../useTellRefusal";

jest.mock("@/lib/show-error", () => ({ showError: jest.fn() }));

const PAGE = "/account";
const REFUSAL = "The password was not changed. Not now";
const ID = "change-password";

const setBar = (href: string) => window.history.replaceState({}, "", href);

describe("useTellRefusal", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    forgetNavigation();
    setBar(PAGE);
  });

  afterEach(() => {
    forgetNavigation();
    setBar("/");
  });

  it("leaves a refusal to the page while the user is there", () => {
    const { result } = renderHook(() => useTellRefusal());
    result.current(REFUSAL, ID);

    expect(showError).not.toHaveBeenCalled();
  });

  it("leaves it to the page after a sort or a filter has changed the query", () => {
    const { result } = renderHook(() => useTellRefusal());
    noteNavigation(`${PAGE}?sort=name`, "replace");
    setBar(`${PAGE}?sort=name`);
    result.current(REFUSAL, ID);

    expect(showError).not.toHaveBeenCalled();
  });

  type Page = ReturnType<typeof renderHook<ReturnType<typeof useTellRefusal>, unknown>>;
  it.each<[string, (page: Page) => void]>([
    ["the page is gone", ({ unmount }) => unmount()],
    ["Back has changed the address, and the page is still loading", () => setBar("/dashboard")],
    ["the page that a link leads to is still loading", () => noteNavigation("/metrics", "push")],
  ])("tells it when %s", (_when, leave) => {
    const page = renderHook(() => useTellRefusal());
    leave(page);
    page.result.current(REFUSAL, ID);

    expect(showError).toHaveBeenCalledTimes(1);
    expect(showError).toHaveBeenCalledWith(REFUSAL, ID);
  });

  it("tells it when the same page is open again, since that is not the form that was sent", () => {
    const { result, unmount } = renderHook(() => useTellRefusal());
    unmount();
    renderHook(() => useTellRefusal());
    result.current(REFUSAL, ID);

    expect(showError).toHaveBeenCalledTimes(1);
  });
});
