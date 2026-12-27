import { act, renderHook } from "@testing-library/react";

import { isOpenedFromApp } from "@/lib/dialog-origin";
import { forgetNavigation, noteNavigation } from "@/lib/navigation-on-its-way";
import { showError } from "@/lib/show-error";

import { useDialogRoute } from "../useDialogRoute";

const mockBack = jest.fn();
const mockRefresh = jest.fn();
const mockReplace = jest.fn();
const mockRouter = { back: mockBack, refresh: mockRefresh, replace: mockReplace };

jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));
jest.mock("@/lib/dialog-origin", () => ({ isOpenedFromApp: jest.fn() }));
jest.mock("@/lib/show-error", () => ({ showError: jest.fn() }));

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

  it("leaves a refusal to the dialog while it is open", () => {
    const { result } = renderHook(() => useDialogRoute());
    act(() => result.current.tellRefusal("Not saved"));

    expect(showError).not.toHaveBeenCalled();
  });

  // An answer that comes after the user has left moved them once more (#413, ADR-0086).
  describe("when the user has left before the answer comes", () => {
    const listHref = () => LIST;

    /** Leaves the dialog, forgets the calls that took, and gives the ways out to the late answer. */
    const leaveBy = (leave: (dialog: ReturnType<typeof renderDialog>) => void) => {
      const dialog = renderDialog();
      leave(dialog);
      act(() => jest.runOnlyPendingTimers());
      jest.clearAllMocks();
      return dialog.result.current;
    };
    const renderDialog = () => renderHook(() => useDialogRoute());
    const setBar = (href: string) => window.history.replaceState({}, "", href);

    const expectOnlyRefreshed = () => {
      act(() => jest.runOnlyPendingTimers());
      expect(mockRefresh).toHaveBeenCalledTimes(1);
      expect(mockBack).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
    };

    const WAYS: [string, (dialog: ReturnType<typeof renderDialog>) => void][] = [
      ["with Back, and the page is still loading", () => setBar(LIST)],
      [
        "with Back",
        ({ unmount }) => {
          setBar(LIST);
          unmount();
        },
      ],
      [
        "by closing it",
        ({ result, unmount }) => {
          act(() => result.current.close());
          setBar(LIST);
          unmount();
        },
      ],
    ];

    describe.each([
      ["from the app", true],
      ["by its address", false],
    ])("a dialog opened %s", (_opened, fromApp) => {
      beforeEach(() => jest.mocked(isOpenedFromApp).mockReturnValue(fromApp));

      it.each(WAYS)("asks for the page again after a save: left %s", (_way, leave) => {
        const { close } = leaveBy(leave);
        act(() => close());
        expectOnlyRefreshed();
      });

      it.each(WAYS)("asks for the page again after a deletion: left %s", (_way, leave) => {
        const { leaveDeleted } = leaveBy(leave);
        act(() => leaveDeleted({ ownPage: OWN_PAGE, listHref }));
        expectOnlyRefreshed();
      });

      it("puts the list in the place of the deleted record's page", () => {
        const { leaveDeleted } = leaveBy(({ unmount }) => {
          setBar(`${OWN_PAGE}/logs?from=list`);
          unmount();
        });
        const listOf = jest.fn((_query: URLSearchParams) => LIST);
        act(() => leaveDeleted({ ownPage: OWN_PAGE, listHref: listOf }));

        expect(mockReplace.mock.calls).toEqual([[LIST]]);
        expect(listOf.mock.calls[0]?.[0].get("from")).toBe("list");
        expect(mockBack).not.toHaveBeenCalled();
      });

      it("leaves the same dialog open when it was opened again", () => {
        const { close } = leaveBy(({ unmount }) => unmount());
        act(() => close());
        expectOnlyRefreshed();
      });
    });

    it("asks for nothing on the sign-in page, which would open the dialog again", () => {
      const { close, leaveDeleted } = leaveBy(({ unmount }) => {
        setBar("/login?returnUrl=%2Fmetrics%2Fnew");
        unmount();
      });
      act(() => {
        close();
        leaveDeleted({ ownPage: OWN_PAGE, listHref });
      });

      for (const move of [mockRefresh, mockBack, mockReplace]) expect(move).not.toHaveBeenCalled();
    });

    // The dialog showed the refusal, and the dialog was gone (#420, ADR-0087).
    it.each(WAYS)("tells a refusal: left %s", (_way, leave) => {
      const { tellRefusal } = leaveBy(leave);
      act(() => tellRefusal("Not saved"));

      expect(showError).toHaveBeenCalledWith("Not saved");
      act(() => jest.runOnlyPendingTimers());
      expect(mockRefresh).not.toHaveBeenCalled();
    });

    it("tells a refusal when the same dialog was opened again, which cannot know of it", () => {
      const { tellRefusal } = leaveBy(({ unmount }) => {
        unmount();
        renderDialog();
      });
      act(() => tellRefusal("Not saved"));

      expect(showError).toHaveBeenCalledTimes(1);
    });

    it("tells nothing about a cancelled request", () => {
      const { tellRefusal } = leaveBy(({ unmount }) => unmount());
      act(() => tellRefusal(""));

      expect(showError).not.toHaveBeenCalled();
    });

    // Next drops a navigation that is loading when another one starts.
    it("does not end what the user has pressed on the deleted record's page", () => {
      const { leaveDeleted } = leaveBy(({ unmount }) => {
        setBar(OWN_PAGE);
        unmount();
      });
      noteNavigation("/metric-categories", "push");
      act(() => leaveDeleted({ ownPage: OWN_PAGE, listHref }));
      forgetNavigation();

      expectOnlyRefreshed();
    });

    it("can be closed when Forward brought it back before the page under it had loaded", () => {
      const { close } = leaveBy(({ result }) => {
        act(() => result.current.close());
        arriveAt(LIST);
        arriveAt(`${OWN_PAGE}/edit`);
      });
      act(() => close());

      expect(mockBack).toHaveBeenCalledTimes(1);
    });

    it("gives way to the list when the deletion ends before its own page has taken its place", () => {
      jest.mocked(isOpenedFromApp).mockReturnValue(false);
      const { leaveDeleted } = leaveBy(({ result }) => act(() => result.current.close()));
      act(() => leaveDeleted({ ownPage: OWN_PAGE, listHref }));

      expect(mockReplace.mock.calls).toEqual([[LIST]]);
      expect(mockBack).not.toHaveBeenCalled();
    });

    it("goes back once when it is closed twice before the browser is back", () => {
      const { result } = renderDialog();
      act(() => {
        result.current.close();
        result.current.close();
      });

      expect(mockBack).toHaveBeenCalledTimes(1);
    });

    it("waits for the browser after a deletion that ends just as the dialog is closed", () => {
      const { leaveDeleted } = leaveBy(({ result }) => act(() => result.current.close()));
      act(() => leaveDeleted({ ownPage: OWN_PAGE, listHref }));
      expect(mockBack).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();

      arriveAt(OWN_PAGE);

      expect(mockReplace.mock.calls).toEqual([[LIST]]);
    });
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
