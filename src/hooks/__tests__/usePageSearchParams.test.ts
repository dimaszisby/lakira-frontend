import { act, renderHook } from "@testing-library/react";

import { goTo } from "@/src/test-utils/movable-navigation";

import { usePageSearchParams } from "../usePageSearchParams";

jest.mock("next/navigation", () => jest.requireActual("@/src/test-utils/movable-navigation"));

const PAGE = "/metrics";
const DIALOG = "/metrics/new";

const openPage = (address: string) => {
  goTo(address);
  return renderHook(() => usePageSearchParams(PAGE));
};

describe("usePageSearchParams", () => {
  it("gives the query of the page's address, and follows it", () => {
    const { result } = openPage(`${PAGE}?q=pulse`);
    expect(result.current?.toString()).toBe("q=pulse");

    act(() => goTo(`${PAGE}?sort=name`));
    expect(result.current?.toString()).toBe("sort=name");

    act(() => goTo(PAGE));
    expect(result.current?.toString()).toBe("");
  });

  it("keeps the page's own query, as the same object, while a dialog has the address", () => {
    const { result } = openPage(`${PAGE}?q=pulse`);
    const own = result.current;

    act(() => goTo(DIALOG));
    expect(result.current).toBe(own);

    act(() => goTo(`${DIALOG}?q=dialog`));
    expect(result.current).toBe(own);
  });

  it("follows the address again when the browser is back at the page", () => {
    const { result } = openPage(`${PAGE}?q=pulse`);
    act(() => goTo(DIALOG));

    act(() => goTo(`${PAGE}?q=sleep`));
    expect(result.current?.toString()).toBe("q=sleep");

    // And it is that query that the next dialog leaves alone.
    act(() => goTo(DIALOG));
    expect(result.current?.toString()).toBe("q=sleep");
  });

  it("gives nothing when the page first shows behind a dialog, until the browser is at the page", () => {
    const { result } = openPage(`${DIALOG}?q=dialog`);
    expect(result.current).toBeNull();

    act(() => goTo(`${PAGE}?q=pulse`));
    expect(result.current?.toString()).toBe("q=pulse");
  });
});
