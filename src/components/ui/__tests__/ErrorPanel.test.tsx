import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";

import { ErrorPanel } from "@/components/ui/ErrorPanel";

const TITLE = "Your metrics couldn't be loaded";
const MESSAGE = "We couldn't reach the server.";

describe("ErrorPanel", () => {
  it("announces its title and message", async () => {
    const { container } = render(
      <ErrorPanel title={TITLE} message={MESSAGE} onRetry={jest.fn()} />,
    );

    const panel = screen.getByRole("alert");
    expect(panel).toHaveTextContent(TITLE);
    expect(panel).toHaveTextContent(MESSAGE);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("is a level-two heading by default, and the level it is given", () => {
    const { rerender } = render(<ErrorPanel title={TITLE} message={MESSAGE} onRetry={jest.fn()} />);
    expect(screen.getByRole("heading", { level: 2, name: TITLE })).toBeInTheDocument();

    rerender(<ErrorPanel title={TITLE} message={MESSAGE} onRetry={jest.fn()} headingLevel={3} />);
    expect(screen.getByRole("heading", { level: 3, name: TITLE })).toBeInTheDocument();
  });

  it("tries again from the keyboard, and hands the focus to the page when it goes away", async () => {
    const user = userEvent.setup();
    const onRetry = jest.fn();
    const { rerender } = render(
      <main tabIndex={-1}>
        <ErrorPanel title={TITLE} message={MESSAGE} onRetry={onRetry} />
      </main>,
    );

    await user.tab();
    expect(screen.getByRole("button", { name: "Try again" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<main tabIndex={-1} />);
    expect(screen.getByRole("main")).toHaveFocus();
  });
});
