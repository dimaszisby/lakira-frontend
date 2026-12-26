import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";

import { LoadError } from "@/components/ui/LoadError";

const MESSAGE = "We couldn't reach the server.";

describe("LoadError", () => {
  it("announces the message", async () => {
    const { container } = render(
      <LoadError message={MESSAGE} onRetry={jest.fn()} isRetrying={false} />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(MESSAGE);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("tries again once, keeps the focus meanwhile, and hands it to the page when it goes away", async () => {
    const user = userEvent.setup();
    const onRetry = jest.fn();
    const { container, rerender } = render(
      <main tabIndex={-1}>
        <LoadError message={MESSAGE} onRetry={onRetry} isRetrying={false} />
      </main>,
    );
    await user.tab();
    await user.keyboard("{Enter}");
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <main tabIndex={-1}>
        <LoadError onRetry={onRetry} isRetrying />
      </main>,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Refreshing…" });
    expect(button).toHaveFocus();
    // jsdom would keep the focus on a disabled button too.
    expect(button).toBeEnabled();
    await user.keyboard("{Enter}");
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();

    rerender(<main tabIndex={-1} />);
    expect(screen.getByRole("main")).toHaveFocus();
  });
});
