import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";

import { LoadMore } from "@/components/ui/LoadMore";

type State = { count: number; hasMore?: boolean; isLoading?: boolean; isError?: boolean };

const LOADING: State = { count: 2, isLoading: true };

/** A list of two rows. `show` is what the list's query says next. */
const setup = ({ asTable = false } = {}) => {
  const onLoadMore = jest.fn();
  const list = ({ count, hasMore = true, isLoading = false, isError = false }: State) => {
    const names = Array.from({ length: count }, (_, index) => `Row ${index + 1}`);
    return (
      <main>
        <LoadMore
          items="metrics"
          count={count}
          hasMore={hasMore}
          isLoading={isLoading}
          isError={isError}
          onLoadMore={onLoadMore}
        >
          {asTable ? (
            <table>
              <tbody>
                {names.map((name) => (
                  <tr key={name} tabIndex={0} aria-label={name}>
                    <td>
                      <button type="button">Edit</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <ul>
              {names.map((name) => (
                <li key={name}>
                  <button type="button">{name}</button>
                  <button type="button">More actions</button>
                </li>
              ))}
            </ul>
          )}
        </LoadMore>
        <button type="button">Elsewhere</button>
      </main>
    );
  };
  const { rerender, container } = render(list({ count: 2 }));

  return {
    user: userEvent.setup(),
    onLoadMore,
    container,
    show: (state: State) => rerender(list(state)),
  };
};

const button = () => screen.getByRole("button", { name: /^load/i });
const press = async (user: ReturnType<typeof userEvent.setup>) => {
  act(() => button().focus());
  await user.keyboard("{Enter}");
};
const expectFocusOn = (name: string) => expect(document.activeElement).toHaveAccessibleName(name);

describe("LoadMore", () => {
  it("keeps the focus while the rows load, and ignores more presses", async () => {
    const { user, onLoadMore, show } = setup();

    await press(user);
    show(LOADING);
    await user.keyboard("{Enter}");
    await user.keyboard(" ");

    expect(onLoadMore).toHaveBeenCalledTimes(1);
    expect(button()).toHaveFocus();
    expect(button()).toBeEnabled();
    expect(button()).toHaveTextContent("Loading…");
    expect(screen.getByText("Loading more metrics")).toHaveAttribute("aria-live", "polite");
  });

  it("moves the focus to the first new row each time, the last time too", async () => {
    const { user, show } = setup();

    await press(user);
    show(LOADING);
    show({ count: 4 });
    expectFocusOn("Row 3");

    await press(user);
    show({ count: 4, isLoading: true });
    show({ count: 6, hasMore: false });
    expectFocusOn("Row 5");
    expect(screen.queryByRole("button", { name: /^load/i })).not.toBeInTheDocument();
  });

  it("moves the focus to the row itself in a table, not to a button in it", async () => {
    const { user, show } = setup({ asTable: true });

    await press(user);
    show(LOADING);
    show({ count: 4 });

    expectFocusOn("Row 3");
  });

  it("keeps the focus when loading fails, and can be pressed again", async () => {
    const { user, onLoadMore, show, container } = setup();

    await press(user);
    show(LOADING);
    show({ count: 2, isError: true });
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load more. Try again.");
    expect(button()).toHaveFocus();
    expect(await axe(container)).toHaveNoViolations();

    await user.keyboard("{Enter}");
    expect(onLoadMore).toHaveBeenCalledTimes(2);
    show({ ...LOADING, isError: true });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    show({ count: 4 });
    expectFocusOn("Row 3");
  });

  it("goes to the last row when there turned out to be no more", async () => {
    const { user, show } = setup();

    await press(user);
    show(LOADING);
    show({ count: 2, hasMore: false });

    expectFocusOn("Row 2");
  });

  it.each([true, false])(
    "leaves the focus where the user put it meanwhile (more to load: %s)",
    async (hasMore) => {
      const { user, show } = setup();

      await press(user);
      show(LOADING);
      await user.click(screen.getByRole("button", { name: "Elsewhere" }));
      show({ count: 4, hasMore });

      expect(screen.getByRole("button", { name: "Row 3" })).toBeInTheDocument();
      expectFocusOn("Elsewhere");
    },
  );

  // Leaving the window blurs the button too, and the browser puts the focus back on return.
  it("still moves the focus when the user looked at another window meanwhile", async () => {
    const { user, show } = setup();

    await press(user);
    show(LOADING);
    act(() => {
      button().dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    show({ count: 4, hasMore: false });

    expectFocusOn("Row 3");
  });

  it("moves nothing when rows come without a press", () => {
    const { show } = setup();

    act(() => button().focus());
    show({ count: 4 });

    expect(button()).toHaveFocus();
  });

  it("has no axe violations", async () => {
    const { container } = setup();

    expect(await axe(container)).toHaveNoViolations();
  });
});
