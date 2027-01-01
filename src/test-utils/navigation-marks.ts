import { screen } from "@testing-library/react";

/** Which entry a navigation bar marks, by the address. The same for the sidebar and the bottom bar. */
export const ADDRESSES_BY_ENTRY: ReadonlyArray<[entry: string, pathname: string]> = [
  ["Dashboard", "/dashboard"],
  ["Metrics", "/metrics"],
  ["Metrics", "/metrics/new"],
  ["Metrics", "/metrics/m-1"],
  ["Metrics", "/metrics/m-1/edit"],
  ["Category", "/metric-categories"],
  ["Category", "/metric-categories/c-1"],
  ["Category", "/metric-categories/c-1/metrics/m-1"],
];

/** The names of the links that are marked, for the eye and for a screen reader. */
export const markedEntries = (): Array<string | null> =>
  screen
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);
