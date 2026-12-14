import { renderHook } from "@testing-library/react";

import { hardReload } from "@/lib/hard-navigate";

import { useReloadOnBackForwardRestore } from "../useReloadOnBackForwardRestore";

jest.mock("@/lib/hard-navigate", () => ({ hardReload: jest.fn() }));
const mockHardReload = jest.mocked(hardReload);

/**
 * A `pageshow` or `pagehide` event as the browser sends it. `persisted` is set on
 * a plain `Event` rather than relying on jsdom's `PageTransitionEvent`.
 */
const dispatchPageTransition = (type: "pageshow" | "pagehide", persisted: boolean) => {
  const event = new Event(type);
  Object.defineProperty(event, "persisted", { value: persisted });
  window.dispatchEvent(event);
};

const rootVisibility = () => document.documentElement.style.visibility;

// S-19, #286, ADR-0065: a signed-in page restored from the back-forward cache
// after sign-out must show nothing of the account. Cypress runs with that cache
// off, so this is the level at which the behaviour can be seen.
describe("useReloadOnBackForwardRestore", () => {
  beforeEach(() => {
    mockHardReload.mockReset();
    document.documentElement.style.visibility = "";
  });

  it("reloads a page restored from the back-forward cache", () => {
    renderHook(() => useReloadOnBackForwardRestore());

    dispatchPageTransition("pageshow", true);

    expect(mockHardReload).toHaveBeenCalledTimes(1);
  });

  it("leaves an ordinary page load alone", () => {
    renderHook(() => useReloadOnBackForwardRestore());

    dispatchPageTransition("pageshow", false);

    expect(mockHardReload).not.toHaveBeenCalled();
  });

  it("hides the page as it goes into the back-forward cache", () => {
    renderHook(() => useReloadOnBackForwardRestore());

    dispatchPageTransition("pagehide", true);

    expect(rootVisibility()).toBe("hidden");
  });

  it("does not hide a page that is unloaded for good", () => {
    renderHook(() => useReloadOnBackForwardRestore());

    dispatchPageTransition("pagehide", false);

    expect(rootVisibility()).toBe("");
  });

  it("stops listening once the shell unmounts", () => {
    const { unmount } = renderHook(() => useReloadOnBackForwardRestore());
    unmount();

    dispatchPageTransition("pagehide", true);
    dispatchPageTransition("pageshow", true);

    expect(rootVisibility()).toBe("");
    expect(mockHardReload).not.toHaveBeenCalled();
  });
});
