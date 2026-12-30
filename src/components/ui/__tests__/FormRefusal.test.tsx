import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";

import { FormRefusal } from "@/components/ui/FormRefusal";

const REFUSAL = "Not now";

describe("FormRefusal", () => {
  let scrollIntoView: jest.SpyInstance;

  beforeEach(() => {
    scrollIntoView = jest.spyOn(Element.prototype, "scrollIntoView");
  });

  afterEach(() => scrollIntoView.mockRestore());

  it("stays still while there is no message", () => {
    render(<FormRefusal message="" />);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("announces a message and brings it into view when it appears", async () => {
    const { container, rerender } = render(<FormRefusal message="" />);
    rerender(<FormRefusal message={REFUSAL} />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(REFUSAL);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toContainElement(alert);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("brings the same message into view again when another try is refused", () => {
    const { rerender } = render(<FormRefusal message={REFUSAL} />);
    rerender(<FormRefusal message="" />);
    rerender(<FormRefusal message={REFUSAL} />);

    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });
});
