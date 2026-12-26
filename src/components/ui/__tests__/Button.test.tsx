import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import type { FormEvent } from "react";
import { createRef } from "react";

import { Button } from "@/components/ui/Button";

describe("Button", () => {
  it("renders with type button by default", () => {
    render(<Button>Save</Button>);

    expect(screen.getByRole("button", { name: /save/i })).toHaveAttribute("type", "button");
  });

  // A browser takes the focus off a button that becomes `disabled`, and jsdom does not, so these
  // check the attribute. `cypress/e2e/stack/list-pages.cy.ts` checks the focus itself (ADR-0078).
  it("says that it is busy while loading, without switching off", () => {
    render(<Button loading>Saving</Button>);

    const button = screen.getByRole("button", { name: /saving/i });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("ignores a click, Enter and Space while loading", async () => {
    const user = userEvent.setup();
    const onClick = jest.fn();
    const { rerender } = render(<Button onClick={onClick}>Refresh</Button>);
    const button = screen.getByRole("button", { name: "Refresh" });
    await user.tab();
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button onClick={onClick} loading>
        Refresh
      </Button>,
    );
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    await user.click(button);

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(button).toHaveFocus();
  });

  it("does not submit its form while loading", async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn((event: FormEvent) => event.preventDefault());
    const form = (loading: boolean) => (
      <form method="post" onSubmit={onSubmit}>
        <input aria-label="Name" />
        <Button type="submit" loading={loading}>
          Save
        </Button>
      </form>
    );
    const { rerender } = render(form(true));

    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Weight{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();

    rerender(form(false));
    await user.type(screen.getByRole("textbox", { name: "Name" }), "{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  // The home page and the 404 render it on the server, where any click handler is an error 500.
  it("adds no click handler of its own when it is not loading", () => {
    expect(Button({ children: "Login" }).props).toHaveProperty("onClick", undefined);
  });

  it("calls onClick when enabled", async () => {
    const user = userEvent.setup();
    const onClick = jest.fn();

    render(<Button onClick={onClick}>Submit</Button>);
    await user.click(screen.getByRole("button", { name: /submit/i }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("forwards ref as a prop", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Button ref={ref}>Save</Button>);

    expect(ref.current).toBe(screen.getByRole("button", { name: /save/i }));
  });

  it("exposes variant and size to the recipe", () => {
    render(
      <Button variant="secondary" size="sm">
        Cancel
      </Button>,
    );

    const button = screen.getByRole("button", { name: /cancel/i });
    expect(button).toHaveAttribute("data-variant", "secondary");
    expect(button).toHaveAttribute("data-size", "sm");
  });

  it("warns in development for an icon-only button without an accessible name", () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

    render(<Button leftIcon={<span aria-hidden>+</span>} />);

    expect(warnSpy).toHaveBeenCalledWith(
      "[Button] Icon-only buttons must have an aria-label for accessibility.",
    );
    warnSpy.mockRestore();
  });

  it("does not warn for an icon-only button with an aria-label", () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

    render(<Button leftIcon={<span aria-hidden>+</span>} aria-label="Create" />);

    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <Button loading leftIcon={<span aria-hidden>+</span>}>
        Save
      </Button>,
    );

    expect(await axe(container)).toHaveNoViolations();
  });
});
