import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";

import { NoSearchResults } from "@/components/ui/NoSearchResults";

describe("NoSearchResults", () => {
  it("names what was searched and quotes the search", () => {
    render(<NoSearchResults items="metrics" query="sleep" />);

    expect(screen.getByRole("heading", { level: 2, name: "No metrics found" })).toBeInTheDocument();
    expect(
      screen.getByText("Nothing matches “sleep”. Try another search, or clear it."),
    ).toBeInTheDocument();
  });

  it("offers nothing to create, since the list may not be empty", () => {
    render(<NoSearchResults items="logs" query="42" />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(<NoSearchResults items="categories" query="health" />);

    expect(await axe(container)).toHaveNoViolations();
  });
});
