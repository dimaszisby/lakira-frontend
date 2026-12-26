import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";

import { Pagination } from "@/components/ui/Pagination";

const GO_TO_PAGE_1_LABEL = /go to page 1$/i;
const NEXT_PAGE_LABEL = /next page/i;
const PREVIOUS_PAGE_LABEL = /previous page/i;
const ARIA_CURRENT_ATTR = "aria-current";
const ARIA_CURRENT_PAGE = "page";

/**
 * Says that it does nothing, and can still hold the focus. A browser takes the focus off a button
 * that becomes `disabled`; jsdom does not, so this checks for the attribute (ADR-0078).
 */
const expectOff = (button: HTMLElement) => {
  expect(button).toHaveAttribute("aria-disabled", "true");
  expect(button).toBeEnabled();
};

describe("Pagination", () => {
  it("renders numbered pages with a known total and navigates", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();

    render(<Pagination page={5} pageSize={10} total={100} onChange={onChange} />);

    const current = screen.getByRole("button", { name: /go to page 5/i });
    expect(current).toHaveAttribute(ARIA_CURRENT_ATTR, ARIA_CURRENT_PAGE);
    expectOff(current);
    expect(screen.getAllByText("...")).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: NEXT_PAGE_LABEL }));
    await user.click(screen.getByRole("button", { name: /go to page 7/i }));

    expect(onChange).toHaveBeenNthCalledWith(1, 6);
    expect(onChange).toHaveBeenNthCalledWith(2, 7);
  });

  it("uses cursor-mode controls when the total is unknown", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();

    render(<Pagination page={3} pageSize={10} onChange={onChange} canPrev={false} canNext />);

    expectOff(screen.getByRole("button", { name: PREVIOUS_PAGE_LABEL }));
    expect(screen.getByText("Page 3")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: NEXT_PAGE_LABEL }));

    expect(onChange).toHaveBeenCalledWith(4);
  });

  it("clamps an out-of-range page to the total", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();

    render(<Pagination page={99} pageSize={10} total={25} onChange={onChange} />);

    expect(screen.getByRole("button", { name: /go to page 3/i })).toHaveAttribute(
      ARIA_CURRENT_ATTR,
      ARIA_CURRENT_PAGE,
    );
    expectOff(screen.getByRole("button", { name: NEXT_PAGE_LABEL }));

    await user.click(screen.getByRole("button", { name: PREVIOUS_PAGE_LABEL }));

    expect(onChange).toHaveBeenCalledWith(2);
  });

  it("ignores a press on a control that is off", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();

    render(<Pagination page={1} pageSize={10} total={50} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: PREVIOUS_PAGE_LABEL }));
    await user.click(screen.getByRole("button", { name: GO_TO_PAGE_1_LABEL }));

    expect(onChange).not.toHaveBeenCalled();
  });

  // Without a total there is no last page to stop at, so only the button itself can refuse.
  it("ignores Next and Previous that are off when the total is unknown", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();

    render(
      <Pagination page={3} pageSize={10} onChange={onChange} canPrev={false} canNext={false} />,
    );
    await user.click(screen.getByRole("button", { name: PREVIOUS_PAGE_LABEL }));
    await user.tab();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");

    expect(screen.getByRole("button", { name: NEXT_PAGE_LABEL })).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps known-total boundaries off even when canPrev/canNext are true", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();

    const { rerender } = render(
      <Pagination page={1} pageSize={10} total={20} canPrev canNext onChange={onChange} />,
    );

    expectOff(screen.getByRole("button", { name: PREVIOUS_PAGE_LABEL }));

    await user.click(screen.getByRole("button", { name: NEXT_PAGE_LABEL }));
    expect(onChange).toHaveBeenCalledWith(2);

    onChange.mockClear();
    rerender(<Pagination page={2} pageSize={10} total={20} canPrev canNext onChange={onChange} />);

    const next = screen.getByRole("button", { name: NEXT_PAGE_LABEL });
    expectOff(next);
    await user.click(next);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("normalizes an invalid pageSize", async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();

    render(<Pagination page={1} pageSize={Number.NaN} total={25} onChange={onChange} />);

    expect(screen.getByRole("button", { name: GO_TO_PAGE_1_LABEL })).toHaveAttribute(
      ARIA_CURRENT_ATTR,
      ARIA_CURRENT_PAGE,
    );

    await user.click(screen.getByRole("button", { name: NEXT_PAGE_LABEL }));
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it("labels the navigation landmark", () => {
    render(
      <Pagination
        page={1}
        pageSize={10}
        total={30}
        onChange={() => {}}
        aria-label="Metric pages"
      />,
    );

    expect(screen.getByRole("navigation", { name: "Metric pages" })).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <Pagination page={5} pageSize={10} total={100} onChange={() => {}} />,
    );

    expect(await axe(container)).toHaveNoViolations();
  });
});
