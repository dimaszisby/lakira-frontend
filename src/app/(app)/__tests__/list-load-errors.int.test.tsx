import { onlineManager } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { http, HttpResponse } from "msw";

import { server } from "@/src/test-utils/msw/server";

import type { ListCase } from "./four-lists";
import { LISTS, openList } from "./four-lists";

// The four lists fail in the same ways and must say the same things, so they share one suite
// (#343). Each used to call itself empty whenever it had no rows, whatever the reason.

// The page number is in the URL, and the lists follow it, so the URL has to move here too.
jest.mock("next/navigation", () => jest.requireActual("@/src/test-utils/movable-navigation"));

type Mode = "pages" | "scroll";

const REFUSAL = "This list is out of reach";
const TRY_AGAIN = "Try again";
const LOAD_MORE = /^load more/i;
const LOADING = /loading content/i;

/**
 * A backend with two pages of one row each, where the test decides which requests fail. They fail
 * with a 400, since a 5xx is retried for seconds first; `load-errors.cy.ts` covers a 503.
 */
const backend = ({ endpoint, rows }: ListCase) => {
  const state: { fails: "all" | "page 2" | "none" } = { fails: "none" };
  server.use(
    http.get(endpoint, ({ request }) => {
      const isSecondPage = new URL(request.url).searchParams.get("after") === "cursor-2";
      if (state.fails === "all" || (state.fails === "page 2" && isSecondPage)) {
        return HttpResponse.json({ status: "fail", message: REFUSAL }, { status: 400 });
      }
      return HttpResponse.json({
        status: "success",
        message: "ok",
        data: {
          items: [rows[isSecondPage ? 1 : 0]],
          nextCursor: isSecondPage ? null : "cursor-2",
          sort: "-createdAt",
          limit: 1,
          q: "",
          totalCount: 150,
        },
      });
    }),
  );
  return state;
};

const expectRow = (text: string) =>
  waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));

const errorPanel = async (title: string) => {
  const heading = await screen.findByRole("heading", { name: title });
  return within(heading.closest('[role="alert"]') as HTMLElement);
};

describe("A list that cannot be loaded", () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    // Outside production, each failed call is logged on purpose.
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    act(() => onlineManager.setOnline(true));
  });

  describe.each(LISTS)("$list", (listCase) => {
    const { title, untrue, texts } = listCase;
    const modes: Mode[] = listCase.list === "logs" ? ["pages"] : ["pages", "scroll"];

    it.each(modes)("says so, and never that it is empty, in %s mode", async (mode) => {
      backend(listCase).fails = "all";

      const { container } = openList(listCase, { mode });

      const panel = await errorPanel(title);
      expect(panel.getByText(REFUSAL)).toBeInTheDocument();
      expect(screen.queryByText(untrue)).not.toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it.each(modes)("does not say that a search found nothing, in %s mode", async (mode) => {
      backend(listCase).fails = "all";

      openList(listCase, { mode, q: "7" });

      await errorPanel(title);
      expect(screen.queryByText(untrue)).not.toBeInTheDocument();
    });

    it.each(modes)("shows its rows once another try works, in %s mode", async (mode) => {
      const user = userEvent.setup();
      const requests = backend(listCase);
      requests.fails = "all";
      openList(listCase, { mode });
      const panel = await errorPanel(title);

      requests.fails = "none";
      await user.click(panel.getByRole("button", { name: TRY_AGAIN }));

      await expectRow(texts[0]);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it.each(modes)("keeps loading while there is no connection, in %s mode", async (mode) => {
      backend(listCase);
      onlineManager.setOnline(false);

      openList(listCase, { mode });

      expect(screen.getByRole("status", { name: LOADING })).toBeInTheDocument();
      expect(screen.queryByText(untrue)).not.toBeInTheDocument();

      act(() => onlineManager.setOnline(true));
      await expectRow(texts[0]);
    });

    it("keeps a way back when a later page fails", async () => {
      const user = userEvent.setup();
      backend(listCase).fails = "page 2";
      openList(listCase, { mode: "pages" });
      await expectRow(texts[0]);

      const nextButton = screen.getByRole("button", { name: "Next page" });
      await user.click(nextButton);
      await errorPanel(title);
      // The same pager, not a new one, so a keyboard user's place in the page is kept.
      expect(nextButton).toBeInTheDocument();
      expect(nextButton).toHaveFocus();
      // Where page 3 starts is not known until page 2 has loaded.
      expect(nextButton).toHaveAttribute("aria-disabled", "true");
      expect(nextButton).toBeEnabled();
      expect(screen.queryByText(untrue)).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Previous page" }));
      await expectRow(texts[0]);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe.each(LISTS.filter(({ list }) => list !== "logs"))("$list, loading more", (listCase) => {
    it("keeps the rows, says that more could not be loaded, and can try again", async () => {
      const user = userEvent.setup();
      const requests = backend(listCase);
      requests.fails = "page 2";
      const { container } = openList(listCase, { mode: "scroll" });
      await expectRow(listCase.texts[0]);

      const button = screen.getByRole("button", { name: LOAD_MORE });
      await user.click(button);
      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load more. Try again.");
      await expectRow(listCase.texts[0]);
      expect(button).toHaveFocus();

      requests.fails = "none";
      await user.keyboard("{Enter}");
      await expectRow(listCase.texts[1]);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      // The button went with the last rows, so the focus goes on to the first new one (#360).
      expect(button).not.toBeInTheDocument();
      expect(document.activeElement).toHaveAccessibleName(
        new RegExp(`^Open .*${listCase.texts[1]}$`),
      );
      expect(await axe(container)).toHaveNoViolations();
    });
  });
});
