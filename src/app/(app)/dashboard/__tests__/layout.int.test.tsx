import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import DashboardLayout from "@/src/app/(app)/dashboard/layout";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

describe("DashboardLayout", () => {
  it("renders the page's one h1 above its content, and the reminder between them", async () => {
    server.use(
      http.get("/api/proxy/auth/profile", () =>
        HttpResponse.json({
          status: "success",
          message: "OK",
          data: { id: "user-1", email: "ada@example.com", emailVerifiedAt: null },
        }),
      ),
    );

    renderWithProviders(
      <DashboardLayout>
        <p>Cards</p>
      </DashboardLayout>,
    );

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const title = screen.getByRole("heading", { level: 1, name: "Dashboard" });
    // The content does not wait for the profile.
    const cards = screen.getByText("Cards");

    const reminder = await screen.findByText("Confirm your email address");
    expect(title.compareDocumentPosition(reminder)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(reminder.compareDocumentPosition(cards)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByRole("button", { name: "Dismiss notice" })).toBeInTheDocument();
  });
});
