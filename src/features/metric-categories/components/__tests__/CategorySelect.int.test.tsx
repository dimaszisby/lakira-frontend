import { onlineManager } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import CategorySelect from "@/features/metric-categories/components/CategorySelect";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

// The real combobox: `CategorySelect.test.tsx` replaces Ariakit, so it cannot show what the
// keyboard reaches.
const AT = "2026-12-20T08:00:00.000Z";
const FAILED = "Categories couldn't be loaded.";
const NONE_FOUND = "No categories found";
const TRY_AGAIN = { name: "Try again" };

/** The picker's backend, with one category. The test decides whether its requests fail. */
const backend = () => {
  const state = { fails: true };
  server.use(
    http.get("/api/proxy/metric-categories", () =>
      state.fails
        ? HttpResponse.json({ status: "fail", message: "Bad request" }, { status: 400 })
        : HttpResponse.json({
            status: "success",
            message: "ok",
            data: {
              items: [
                {
                  id: "c-1",
                  name: "Health",
                  color: "#E897A3",
                  icon: "🔥",
                  metricCount: 1,
                  createdAt: AT,
                  updatedAt: AT,
                },
              ],
              nextCursor: null,
              sort: "-metricCount",
              limit: 15,
              q: "",
            },
          }),
    ),
  );
  return state;
};

const renderPicker = (onChange = jest.fn()) => ({
  onChange,
  ...renderWithProviders(
    <>
      <label htmlFor="category">Category</label>
      <CategorySelect id="category" catId={null} onChange={onChange} />
    </>,
  ),
});

/**
 * Presses the down arrow until `option` is the active one. Ariakit learns about a new option on the
 * next animation frame, so on a slow machine a press right after it appears moves nowhere (#362).
 */
const arrowDownTo = (user: ReturnType<typeof userEvent.setup>, option: HTMLElement) =>
  waitFor(async () => {
    if (!option.hasAttribute("data-active-item")) await user.keyboard("{ArrowDown}");
    expect(option).toHaveAttribute("data-active-item");
  });

describe("CategorySelect when its categories cannot be loaded", () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    // Outside production, each failed call is logged on purpose.
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    act(() => onlineManager.setOnline(true));
  });

  it("says so, and not that there are none", async () => {
    const user = userEvent.setup();
    backend();
    const { container } = renderPicker();

    await user.click(screen.getByRole("combobox"));

    expect(await screen.findByRole("alert")).toHaveTextContent(FAILED);
    expect(screen.queryByText(NONE_FOUND)).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("tries again and chooses a category, all from the keyboard", async () => {
    const user = userEvent.setup();
    const requests = backend();
    const { onChange } = renderPicker();
    await user.tab();
    expect(screen.getByRole("combobox")).toHaveFocus();
    const tryAgain = await screen.findByRole("option", TRY_AGAIN);

    requests.fails = false;
    await arrowDownTo(user, tryAgain);
    await user.keyboard("{Enter}");

    const option = await screen.findByRole("option", { name: /health/i });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();

    await arrowDownTo(user, option);
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("c-1");
  });

  it("does not offer to create a category that may already exist", async () => {
    const user = userEvent.setup();
    backend();
    renderPicker();

    await user.type(screen.getByRole("combobox"), "Health");

    await screen.findByRole("option", TRY_AGAIN);
    expect(screen.queryByRole("button", { name: /create/i })).not.toBeInTheDocument();
  });

  it("keeps loading while there is no connection", async () => {
    const user = userEvent.setup();
    backend().fails = false;
    onlineManager.setOnline(false);
    renderPicker();

    await user.click(screen.getByRole("combobox"));

    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByText(NONE_FOUND)).not.toBeInTheDocument();
  });
});

// Without a name they are announced as just "dialog" and "list box" (#357).
describe("CategorySelect when it opens", () => {
  it("names its popup and the list in it", async () => {
    const user = userEvent.setup();
    backend().fails = false;
    const { container } = renderPicker();

    await user.click(screen.getByRole("combobox"));

    await screen.findByRole("option", { name: /health/i });
    expect(screen.getByRole("dialog", { name: "Categories" })).toBeVisible();
    expect(screen.getByRole("listbox", { name: "Categories" })).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });
});
