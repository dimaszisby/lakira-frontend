import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";

import DashboardLayout from "@/src/app/(app)/dashboard/layout";

describe("DashboardLayout", () => {
  // Without providers or a server to ask: the layout is prepared for every page that links here, so
  // it loads nothing (#372).
  it("renders the page's one h1 above its content", async () => {
    const { container } = render(
      <DashboardLayout>
        <p>Cards</p>
      </DashboardLayout>,
    );

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const title = screen.getByRole("heading", { level: 1, name: "Dashboard" });
    expect(title.compareDocumentPosition(screen.getByText("Cards"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
