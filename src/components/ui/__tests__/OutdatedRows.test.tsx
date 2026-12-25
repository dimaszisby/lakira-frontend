import { render, screen } from "@testing-library/react";

import { OutdatedRows } from "@/components/ui/OutdatedRows";

describe("OutdatedRows", () => {
  it("dims its rows and says that they are being replaced, only while they are", () => {
    const { rerender } = render(
      <OutdatedRows isOutdated>
        <p>Weight</p>
      </OutdatedRows>,
    );
    const rows = screen.getByText("Weight").parentElement;
    expect(rows).toHaveAttribute("aria-busy", "true");
    expect(rows).toHaveClass("opacity-50");

    rerender(
      <OutdatedRows isOutdated={false}>
        <p>Weight</p>
      </OutdatedRows>,
    );
    expect(rows).not.toHaveAttribute("aria-busy");
    expect(rows).not.toHaveClass("opacity-50");
  });
});
