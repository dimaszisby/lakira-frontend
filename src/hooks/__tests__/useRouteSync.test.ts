import { act, renderHook } from "@testing-library/react";

import type { QueryParams } from "@/lib/routes";
import { metricRoutes } from "@/lib/routes";
import { currentPath, currentSearch, goTo } from "@/src/test-utils/movable-navigation";

import { useRouteSync } from "../useRouteSync";

jest.mock("next/navigation", () => jest.requireActual("@/src/test-utils/movable-navigation"));

const PAGE = "/metrics";
const DIALOG = "/metrics/new";

const serialize = (state: { q: string }): QueryParams => state;
const buildHref = (query: QueryParams) => metricRoutes.list(query);

const openPage = () => {
  goTo(`${PAGE}?q=pulse`);
  return renderHook(() => useRouteSync({ serialize, buildHref }));
};

describe("useRouteSync", () => {
  it("writes the state to the page's address", () => {
    const { result } = openPage();

    act(() => result.current({ q: "sleep" }));

    expect(currentPath()).toBe(PAGE);
    expect(currentSearch().get("q")).toBe("sleep");
  });

  it("leaves the address alone while Back is loading another page", () => {
    const { result } = openPage();
    // The bar changes first. The page and its `pathname` follow once the other page is there.
    window.history.replaceState(null, "", "/dashboard");

    act(() => result.current({ q: "sleep" }));

    expect(currentSearch().get("q")).toBe("pulse");
    expect(window.location.pathname).toBe("/dashboard");
  });

  it("leaves the address alone while a dialog has it", () => {
    const { result } = openPage();
    act(() => goTo(DIALOG));

    act(() => result.current({ q: "sleep" }));

    expect(currentPath()).toBe(DIALOG);
    expect(currentSearch().toString()).toBe("");
  });

  // An effect that depends on the updater then runs again, and writes what it could not before.
  it("gives a new updater when the dialog opens and when it closes, and at no other time", () => {
    const { result, rerender } = openPage();
    const first = result.current;
    act(() => goTo(`${PAGE}?q=sleep`));
    rerender();
    expect(result.current).toBe(first);

    act(() => goTo(DIALOG));
    const behindDialog = result.current;
    expect(behindDialog).not.toBe(first);

    act(() => goTo(`${PAGE}?q=sleep`));
    expect(result.current).not.toBe(behindDialog);
  });
});
