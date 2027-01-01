import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { delay, http, HttpResponse } from "msw";
import type { FormEvent } from "react";
import { useState } from "react";

import CategorySelect from "@/features/metric-categories/components/CategorySelect";
import { CATEGORY_DEFAULTS } from "@/features/metric-categories/constants";
import { server } from "@/src/test-utils/msw/server";
import { renderWithProviders } from "@/src/test-utils/renderWithProviders";

// The real combobox: `CategorySelect.test.tsx` replaces Ariakit, so it cannot show what the
// keyboard reaches.
const SORT = "-metricCount";
const AT = "2026-12-20T08:00:00.000Z";
const FAILED = "Categories couldn't be loaded.";
const NONE_FOUND = "No categories found";
const TRY_AGAIN = { name: "Try again" };
const CATEGORIES = "/api/proxy/metric-categories";
const ACTIVE = "data-active-item";

const row = (name: string) => ({
  ...CATEGORY_DEFAULTS,
  id: `id of ${name}`,
  name,
  metricCount: 0,
  createdAt: AT,
  updatedAt: AT,
});

/** The picker's backend, with one category. The test decides whether its requests fail. */
const backend = () => {
  const state = { fails: true };
  server.use(
    http.get(CATEGORIES, () =>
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
              sort: SORT,
              limit: 15,
              q: "",
            },
          }),
    ),
  );
  return state;
};

const renderPicker = (onChange = jest.fn()) => {
  const onSubmit = jest.fn((event: FormEvent) => event.preventDefault());
  return {
    onChange,
    onSubmit,
    ...renderWithProviders(
      <form method="post" onSubmit={onSubmit}>
        <label htmlFor="category">Category</label>
        <CategorySelect id="category" catId={null} onChange={onChange} />
        <button type="submit">Save</button>
      </form>,
    ),
  };
};

/** Keeps the choice, as the form does. */
const Picker = ({ initial }: { initial?: string }) => {
  const [catId, setCatId] = useState(initial);
  return (
    <>
      <label htmlFor="category">Category</label>
      <CategorySelect id="category" catId={catId ?? null} onChange={setCatId} />
    </>
  );
};

/**
 * Presses the down arrow until `option` is the active one. Ariakit learns about a new option on the
 * next animation frame, so on a slow machine a press right after it appears moves nowhere (#362).
 */
const arrowDownTo = (user: ReturnType<typeof userEvent.setup>, option: HTMLElement) =>
  waitFor(async () => {
    if (!option.hasAttribute(ACTIVE)) await user.keyboard("{ArrowDown}");
    expect(option).toHaveAttribute(ACTIVE);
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
    expect(screen.queryByText(/create/i)).not.toBeInTheDocument();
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

// Enter with no active option went to the form, which was saved without the category (#401).
describe("CategorySelect when Enter is pressed on typed text", () => {
  /** A backend that searches these names, in this order. A search waits while `held` is pending. */
  const searching = (...names: string[]) => {
    const state = { held: Promise.resolve() };
    server.use(
      http.get(CATEGORIES, async ({ request }) => {
        const q = new URL(request.url).searchParams.get("q") ?? "";
        if (q) await state.held;
        const items = names
          .filter((name) => name.toLowerCase().includes(q.toLowerCase()))
          .map((name) => ({
            ...CATEGORY_DEFAULTS,
            id: `id of ${name}`,
            name,
            metricCount: 0,
            createdAt: AT,
            updatedAt: AT,
          }));
        return HttpResponse.json({
          status: "success",
          message: "ok",
          data: { items, nextCursor: null, sort: SORT, limit: 15, q },
        });
      }),
    );
    return state;
  };
  const option = (name: string) =>
    screen.findByRole("option", {
      name: (label) => label.replace(/[^a-z ]/gi, "").trim() === name,
    });

  it.each([
    ["the exact name before a more used one", "health", "Health"],
    ["the first match when no name is exact", "heal", "Mental Health"],
  ])("chooses %s", async (_label, typed, chosen) => {
    const user = userEvent.setup();
    searching("Mental Health", "Health");
    const { onChange, onSubmit } = renderPicker();

    await user.type(screen.getByRole("combobox"), typed);
    const expected = await option(chosen);
    await waitFor(() => expect(expected).toHaveAttribute(ACTIVE));
    await user.keyboard("{Enter}");

    expect(onChange).toHaveBeenCalledWith(`id of ${chosen}`);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("chooses nothing before the search has answered, and the match once it has", async () => {
    const user = userEvent.setup();
    let answer = () => {};
    searching("Sleep", "Strength").held = new Promise((resolve) => {
      answer = resolve;
    });
    const { onChange, onSubmit } = renderPicker();
    await user.click(screen.getByRole("combobox"));
    await option("Sleep");

    await user.keyboard("str{Enter}");

    // Not the first of the rows that were there before the text.
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();

    // That early Enter must not leave the answer without a highlighted row.
    answer();
    const strength = await option("Strength");
    await waitFor(() => expect(strength).toHaveAttribute(ACTIVE));
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("id of Strength");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("opens a closed list again, instead of submitting the form", async () => {
    const user = userEvent.setup();
    searching("Strength");
    const { onChange, onSubmit } = renderPicker();
    await user.type(screen.getByRole("combobox"), "str");
    await option("Strength");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    await user.keyboard("{Enter}");

    const strength = await option("Strength");
    expect(onSubmit).not.toHaveBeenCalled();
    await waitFor(() => expect(strength).toHaveAttribute(ACTIVE));
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("id of Strength");
  });

  it("still submits the form from an empty field", async () => {
    const user = userEvent.setup();
    searching("Strength");
    const { onChange, onSubmit } = renderPicker();
    await user.click(screen.getByRole("combobox"));
    expect(await option("Strength")).not.toHaveAttribute(ACTIVE);

    await user.keyboard("{Enter}");

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});

// It was a plain button in the list box, which the arrow keys missed (#382).
describe("CategorySelect when the typed category is new", () => {
  const TYPED = "Growth";
  const CREATE = { name: `Create "${TYPED}"` };
  const CREATING = { name: "Creating…" };
  const TAKEN = "Category already exists";

  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  /** The backend above, which finds nothing for a new name and can refuse to create it. */
  const creatingBackend = () => {
    const state = { isTaken: false, isHeld: false, isSlow: false, created: [] as unknown[] };
    server.use(
      http.get(CATEGORIES, async ({ request }) => {
        const q = new URL(request.url).searchParams.get("q") ?? "";
        if (state.isHeld) await delay("infinite");
        return HttpResponse.json({
          status: "success",
          message: "ok",
          data: { items: [], nextCursor: null, sort: SORT, limit: 15, q },
        });
      }),
      http.post(CATEGORIES, async ({ request }) => {
        state.created.push(await request.json());
        if (state.isHeld) await delay("infinite");
        if (state.isSlow) await delay(100);
        return state.isTaken
          ? HttpResponse.json({ status: "fail", message: TAKEN, data: null }, { status: 409 })
          : HttpResponse.json(
              {
                status: "success",
                message: "created",
                data: {
                  id: "c-2",
                  ...CATEGORY_DEFAULTS,
                  name: TYPED,
                  createdAt: AT,
                  updatedAt: AT,
                },
              },
              { status: 201 },
            );
      }),
    );
    return state;
  };

  it("creates it, all from the keyboard", async () => {
    const user = userEvent.setup();
    const requests = creatingBackend();
    const { onChange, onSubmit, container } = renderPicker();
    await user.tab();
    await user.keyboard(TYPED);

    const create = await screen.findByRole("option", CREATE);
    expect(await axe(container)).toHaveNoViolations();

    await arrowDownTo(user, create);
    await user.keyboard("{Enter}");

    await waitFor(() => expect(onChange).toHaveBeenCalledWith("c-2"));
    expect(requests.created).toEqual([
      { name: TYPED, color: CATEGORY_DEFAULTS.color, icon: CATEGORY_DEFAULTS.icon },
    ]);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox")).toHaveFocus();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("creates it on Enter alone, when nothing matches", async () => {
    const user = userEvent.setup();
    creatingBackend();
    const { onChange, onSubmit } = renderPicker();
    await user.type(screen.getByRole("combobox"), TYPED);
    const create = await screen.findByRole("option", CREATE);

    await waitFor(() => expect(create).toHaveAttribute(ACTIVE));
    await user.keyboard("{Enter}");

    await waitFor(() => expect(onChange).toHaveBeenCalledWith("c-2"));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("waits for the search before it offers to create it", async () => {
    const user = userEvent.setup();
    creatingBackend().isHeld = true;
    renderPicker();

    await user.type(screen.getByRole("combobox"), TYPED);

    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByText(CREATE.name)).not.toBeInTheDocument();
  });

  it("says why it could not create it, and tries again", async () => {
    const user = userEvent.setup();
    const requests = creatingBackend();
    requests.isTaken = true;
    const { onChange, container } = renderPicker();
    const field = screen.getByRole("combobox");
    await user.type(field, TYPED);
    await arrowDownTo(user, await screen.findByRole("option", CREATE));
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(TAKEN);
    expect(await axe(container)).toHaveNoViolations();
    expect(field).toHaveValue(TYPED);
    expect(onChange).not.toHaveBeenCalled();

    // The option is still the active one, so Enter alone is enough.
    requests.isTaken = false;
    await user.keyboard("{Enter}");
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("c-2"));
    expect(requests.created).toHaveLength(2);
  });

  it("drops that message when the text changes", async () => {
    const user = userEvent.setup();
    creatingBackend().isTaken = true;
    renderPicker();
    const field = screen.getByRole("combobox");
    await user.type(field, TYPED);
    await user.click(await screen.findByRole("option", CREATE));
    await screen.findByRole("alert");

    await user.type(field, "s");

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ignores Enter while it creates, and does not submit the form", async () => {
    const user = userEvent.setup();
    const requests = creatingBackend();
    const { onSubmit } = renderPicker();
    await user.type(screen.getByRole("combobox"), TYPED);
    const create = await screen.findByRole("option", CREATE);
    requests.isHeld = true;
    await arrowDownTo(user, create);
    await user.keyboard("{Enter}");

    const creating = await screen.findByRole("option", CREATING);
    expect(creating).toHaveAttribute("aria-disabled", "true");
    expect(creating).toHaveAttribute(ACTIVE);
    await user.keyboard("{Enter}");
    await user.click(creating);

    expect(requests.created).toHaveLength(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("does not take the focus back when the user has moved on", async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker();
    creatingBackend().isSlow = true;
    await user.type(screen.getByRole("combobox"), TYPED);
    await user.click(await screen.findByRole("option", CREATE));

    const save = screen.getByRole("button", { name: "Save" });
    act(() => save.focus());

    await waitFor(() => expect(onChange).toHaveBeenCalledWith("c-2"));
    expect(save).toHaveFocus();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});

// The field looked the chosen category up in the rows it had loaded, and choosing one empties the
// text, which brings back the most used ones (#403).
describe("CategorySelect when the chosen category is not among the first rows", () => {
  const FIRST = "Sleep";
  const RARE = "Stretching";
  const NEW = "Growth";
  const PREVIEW = ".category-select-preview";
  const CLEAR = { name: "Clear selected category" };

  /** Without a search only the first rows come back, as with more categories than fit on a page. */
  const manyCategories = () => {
    const state = { unsearched: 0 };
    server.use(
      http.get(CATEGORIES, ({ request }) => {
        const q = new URL(request.url).searchParams.get("q") ?? "";
        if (!q) state.unsearched += 1;
        const items = q ? [RARE].filter((name) => name.toLowerCase().includes(q)) : [FIRST];
        return HttpResponse.json({
          status: "success",
          message: "ok",
          data: { items: items.map(row), nextCursor: null, sort: SORT, limit: 15, q },
        });
      }),
      http.post(CATEGORIES, () =>
        HttpResponse.json(
          { status: "success", message: "created", data: row(NEW) },
          { status: 201 },
        ),
      ),
    );
    return state;
  };

  /** Opens the list again, to see that the first rows are back: that is when the name went. */
  const expectFirstRowsBack = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("combobox"));
    await screen.findByRole("option", { name: new RegExp(FIRST) });
    await user.keyboard("{Escape}");
  };

  it("keeps one that was found by searching, until it is cleared", async () => {
    const user = userEvent.setup();
    manyCategories();
    const { container } = renderWithProviders(<Picker />);
    await user.type(screen.getByRole("combobox"), "stretch");
    await user.click(await screen.findByRole("option", { name: new RegExp(RARE) }));

    await expectFirstRowsBack(user);
    expect(container.querySelector(PREVIEW)).toHaveTextContent(RARE);
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole("button", CLEAR));
    await expectFirstRowsBack(user);
    expect(container.querySelector(PREVIEW)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", CLEAR)).not.toBeInTheDocument();
  });

  it("keeps one that was just created", async () => {
    const user = userEvent.setup();
    manyCategories();
    const { container } = renderWithProviders(<Picker />);
    await user.type(screen.getByRole("combobox"), NEW);
    await user.click(await screen.findByRole("option", { name: `Create "${NEW}"` }));

    await expectFirstRowsBack(user);
    expect(container.querySelector(PREVIEW)).toHaveTextContent(NEW);
  });

  // The preview is hidden from screen readers, and the input under it is empty (#440).
  describe("for a screen reader", () => {
    const NONE = "No category chosen";

    it("says which one is chosen, created or cleared, in the same status each time", async () => {
      const user = userEvent.setup();
      manyCategories();
      const { container } = renderWithProviders(<Picker />);
      const field = screen.getByRole("combobox");
      expect(field).toHaveAccessibleDescription(NONE);
      // Only a change inside an element that was there before is read out.
      const status = screen.getByText(NONE);
      expect(status).toHaveAttribute("role", "status");

      await user.type(field, "stretch");
      await user.click(await screen.findByRole("option", { name: new RegExp(RARE) }));
      expect(field).toHaveAccessibleDescription(`Chosen category: ${RARE}`);
      expect(status).toHaveTextContent(RARE);
      expect(await axe(container)).toHaveNoViolations();

      // Still the truth while another one is typed.
      await user.type(field, NEW);
      expect(status).toHaveTextContent(RARE);
      await user.click(await screen.findByRole("option", { name: `Create "${NEW}"` }));
      await waitFor(() => expect(status).toHaveTextContent(`Chosen category: ${NEW}`));

      await user.click(screen.getByRole("button", CLEAR));
      expect(status).toHaveTextContent(NONE);
      expect(field).toHaveAccessibleDescription(NONE);
      expect(status).toBeInTheDocument();
    });

    it("does not say that none is chosen when it does not know the name", () => {
      manyCategories();
      renderWithProviders(
        <>
          <p id="hint">Optional</p>
          <label htmlFor="category">Category</label>
          <CategorySelect
            id="category"
            catId="unknown"
            onChange={jest.fn()}
            aria-describedby="hint"
          />
        </>,
      );

      expect(screen.getByRole("combobox")).toHaveAccessibleDescription(/^Optional\s*$/);
    });
  });
});

// The texts stood in the list box, which axe refuses when it holds no option (#429).
describe("CategorySelect when its list has something to say", () => {
  const LOADING = "Loading…";
  const LOADING_MORE = "Loading more…";
  /** The field has a status of its own, for the chosen category. */
  const popupStatus = () => within(screen.getByRole("dialog")).getByRole("status");

  /** A first page, or nothing for a search. What is `held` never answers. */
  const answering = ({ held }: { held?: "search" | "next page" } = {}) =>
    server.use(
      http.get(CATEGORIES, async ({ request }) => {
        const params = new URL(request.url).searchParams;
        const q = params.get("q") ?? "";
        if (held === "search" && q) await delay("infinite");
        if (params.has("after")) await delay("infinite");
        const first = { ...CATEGORY_DEFAULTS, id: "c-1", name: "Health", metricCount: 1 };
        return HttpResponse.json({
          status: "success",
          message: "ok",
          data: {
            items: q ? [] : [{ ...first, createdAt: AT, updatedAt: AT }],
            nextCursor: held === "next page" ? "next" : null,
            sort: SORT,
            limit: 15,
            q,
          },
        });
      }),
    );

  it.each([
    ["that it searches", "search" as const, "health", LOADING],
    // One letter is too short to offer "Create".
    ["that nothing was found", undefined, "x", NONE_FOUND],
  ])("says %s outside the list box, which holds only options", async (_what, held, typed, text) => {
    const user = userEvent.setup();
    answering({ held });
    const { container } = renderPicker();

    await user.type(screen.getByRole("combobox"), typed);

    await waitFor(() => expect(popupStatus()).toHaveTextContent(text));
    const list = screen.getByRole("listbox");
    expect(list).toBeEmptyDOMElement();
    expect(list.getAttribute("aria-busy")).toBe(text === LOADING ? "true" : null);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("says that it loads more outside the list box too", async () => {
    const user = userEvent.setup();
    answering({ held: "next page" });
    const { container } = renderPicker();
    await user.click(screen.getByRole("combobox"));
    await screen.findByRole("option", { name: /health/i });
    expect(popupStatus()).toBeEmptyDOMElement();

    fireEvent.scroll(screen.getByRole("listbox"));

    await waitFor(() => expect(popupStatus()).toHaveTextContent(LOADING_MORE));
    expect(screen.getByRole("listbox")).not.toHaveTextContent(LOADING_MORE);
    expect(await axe(container)).toHaveNoViolations();
  });
});

// The chosen row had only a tint, so a screen reader read it like every other one (#455).
describe("CategorySelect when its list holds the chosen category", () => {
  const SLEEP = /Sleep/;
  const WALKING = /Walking/;
  const SELECTED = "aria-selected";

  const option = (name: RegExp) => screen.findByRole("option", { name });
  const selectedRows = () => screen.queryAllByRole("option", { selected: true });

  /** Opens a picker that starts with "Walking", the second of its two categories. */
  const openList = async () => {
    server.use(
      http.get(CATEGORIES, ({ request }) => {
        const q = new URL(request.url).searchParams.get("q") ?? "";
        const names = ["Sleep", "Walking"].filter((name) => name.toLowerCase().includes(q));
        return HttpResponse.json({
          status: "success",
          message: "ok",
          data: { items: names.map(row), nextCursor: null, sort: SORT, limit: 15, q },
        });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<Picker initial={row("Walking").id} />);
    await user.click(screen.getByRole("combobox"));
    await option(WALKING);
    return user;
  };

  it("says which row is the chosen one, and marks it with more than a colour", async () => {
    const user = await openList();
    expect(selectedRows()).toEqual([await option(WALKING)]);
    expect(await option(SLEEP)).toHaveAttribute(SELECTED, "false");
    expect((await option(WALKING)).querySelector("svg")).toBeInTheDocument();
    expect((await option(SLEEP)).querySelector("svg")).not.toBeInTheDocument();
    expect(await axe(screen.getByRole("dialog"))).toHaveNoViolations();

    await user.click(await option(SLEEP));
    await user.click(screen.getByRole("combobox"));
    expect(await option(SLEEP)).toHaveAttribute(SELECTED, "true");
    expect(selectedRows()).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Clear selected category" }));
    await user.click(screen.getByRole("combobox"));
    expect(await option(SLEEP)).toHaveAttribute(SELECTED, "false");
    expect(selectedRows()).toHaveLength(0);
  });

  it("does not select a row that the arrow keys only pass", async () => {
    const user = await openList();
    await arrowDownTo(user, await option(SLEEP));
    expect(selectedRows()).toEqual([await option(WALKING)]);
  });

  it("does not present the offer to create one as a choice", async () => {
    const user = await openList();
    await user.type(screen.getByRole("combobox"), "walk");
    expect(await option(/^Create/)).not.toHaveAttribute(SELECTED);
    expect(await option(WALKING)).toHaveAttribute(SELECTED, "true");
  });
});
