import { act, renderHook } from "@testing-library/react";

import { isOpenedFromApp } from "@/lib/dialog-origin";

import { useDialogRoute } from "../useDialogRoute";

const mockBack = jest.fn();
const mockRefresh = jest.fn();
const mockReplace = jest.fn();
const mockRouter = { back: mockBack, refresh: mockRefresh, replace: mockReplace };

jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));
jest.mock("@/lib/dialog-origin", () => ({ isOpenedFromApp: jest.fn() }));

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
    jest.mocked(isOpenedFromApp).mockReturnValue(true);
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

  // Going back would leave the app, or lead to the sign-in page (#392).
  describe("when the dialog was opened by its address", () => {
    const listHref = (query: URLSearchParams) => `/metrics?${query.toString()}`;

    beforeEach(() => jest.mocked(isOpenedFromApp).mockReturnValue(false));

    const expectPage = (address: string) => {
      act(() => jest.runOnlyPendingTimers());
      expect(mockReplace.mock.calls).toEqual([[address]]);
      expect(mockRefresh).toHaveBeenCalledTimes(1);
      expect(mockBack).not.toHaveBeenCalled();
    };

    it("puts the dialog's page in its place when it is closed", () => {
      const { result } = renderHook(() => useDialogRoute());
      act(() => result.current.close());

      expectPage(OWN_PAGE);
    });

    // The user pressed Back during a save. Leaving once more is wrong too, which is #413.
    it("goes by the address it was opened at when another one is in the bar", () => {
      const { result } = renderHook(() => useDialogRoute());
      window.history.replaceState({}, "", "/metrics?q=pulse");
      act(() => result.current.close());

      expect(isOpenedFromApp).toHaveBeenCalledWith(`${OWN_PAGE}/edit`);
      expectPage(OWN_PAGE);
    });

    it("puts the list in its place when the record is deleted", () => {
      const { result } = renderHook(() => useDialogRoute());
      act(() => result.current.leaveDeleted({ ownPage: OWN_PAGE, listHref }));

      expectPage("/metrics?");
    });

    it("puts the category's page in its place when one of its metrics is deleted", () => {
      window.history.replaceState({}, "", "/metric-categories/c1/metrics/m1");
      const { result } = renderHook(() => useDialogRoute());
      act(() => result.current.leaveDeleted({ ownPage: OWN_PAGE, listHref }));

      expectPage("/metric-categories/c1");
    });
  });
});
