import { act, renderHook } from "@testing-library/react";

import { useDialogRoute } from "../useDialogRoute";

const mockBack = jest.fn();
const mockRefresh = jest.fn();
const mockReplace = jest.fn();
const mockRouter = { back: mockBack, refresh: mockRefresh, replace: mockReplace };

jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));

const OWN_PAGE = "/metrics/m1";
const LIST = "/metrics?sort=name";

/** What the browser does after `back()`: the address changes, then `popstate` fires. */
const arriveAt = (address: string) => {
  window.history.replaceState({}, "", address);
  window.dispatchEvent(new PopStateEvent("popstate"));
};

describe("useDialogRoute", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    window.history.replaceState({}, "", `${OWN_PAGE}/edit`);
  });

  afterEach(() => {
    jest.useRealTimers();
    window.history.replaceState({}, "", "/");
  });

  it("goes back and asks for the page again when the dialog is closed", () => {
    const { result } = renderHook(() => useDialogRoute());

    act(() => result.current.close());
    act(() => jest.runOnlyPendingTimers());

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  describe("after a deletion", () => {
    const listHref = jest.fn((_query: URLSearchParams) => LIST);
    const leave = () => {
      const { result } = renderHook(() => useDialogRoute());
      act(() => result.current.leaveDeleted({ ownPage: OWN_PAGE, listHref }));
    };

    it.each(["", "/logs", "/settings"])(
      "puts the list in the place of the deleted record's own page%s",
      (tab) => {
        leave();
        expect(mockBack).toHaveBeenCalledTimes(1);
        // Until the browser is back, nothing says which page is under the dialog.
        expect(mockReplace).not.toHaveBeenCalled();

        arriveAt(`${OWN_PAGE}${tab}?from=list`);

        expect(mockReplace).toHaveBeenCalledWith(LIST);
        expect(listHref.mock.calls[0]?.[0].get("from")).toBe("list");
        expect(mockRefresh).not.toHaveBeenCalled();
      },
    );

    it.each(["/metrics", "/metric-categories/c1", "/metrics/m10"])(
      "stays on %s, which is not its page",
      (address) => {
        leave();
        arriveAt(address);

        expect(mockRefresh).toHaveBeenCalledTimes(1);
        expect(mockReplace).not.toHaveBeenCalled();
      },
    );

    it("leaves later visits alone", () => {
      leave();
      arriveAt("/metrics");
      arriveAt(OWN_PAGE);

      expect(mockReplace).not.toHaveBeenCalled();
    });
  });
});
