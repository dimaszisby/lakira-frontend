import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { toast } from "react-hot-toast";

import { Modal } from "@/components/ui/Modal";
import { Toaster } from "@/components/ui/Toaster";
import { closeError, showError } from "@/lib/show-error";

const REFUSAL = 'The category "Sport" was not saved. Not now';
const CLOSE = { name: "Close message" };
const FIRST = "The first";
const SECOND = "The second";

const showRefusal = async (message = REFUSAL) => {
  act(() => {
    showError(message);
  });
  await screen.findByText(message);
};

describe("Toaster", () => {
  afterEach(() => {
    act(() => {
      toast.remove();
    });
  });

  it("tells an error as an alert, with the button to close it beside the text", async () => {
    render(<Toaster />);
    await showRefusal();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(REFUSAL);
    expect(alert).not.toContainElement(screen.getByRole("button", CLOSE));
    expect(await axe(document.body)).toHaveNoViolations();
  });

  it("keeps an error until it is closed, and lets good news go by itself", async () => {
    jest.useFakeTimers();
    try {
      render(<Toaster />);
      act(() => {
        showError(REFUSAL);
        toast.success("Logged out successfully");
      });
      expect(screen.getByRole("status")).toHaveTextContent("Logged out successfully");
      expect(screen.getAllByRole("button")).toHaveLength(1);

      // In steps: the one that dismisses a message starts the one that removes it.
      for (let minute = 0; minute < 10; minute += 1) act(() => jest.advanceTimersByTime(60_000));

      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(REFUSAL);
    } finally {
      jest.useRealTimers();
    }
  });

  it("closes the message that is pressed, and leaves the others", async () => {
    const user = userEvent.setup();
    render(<Toaster />);
    await showRefusal(FIRST);
    await showRefusal(SECOND);

    // The newest is on top.
    await user.click(screen.getAllByRole("button", CLOSE)[0]);

    await waitFor(() => expect(screen.queryByText(SECOND)).not.toBeInTheDocument());
    expect(screen.getByText(FIRST)).toBeInTheDocument();
  });

  it("shows nothing for an empty text", () => {
    render(<Toaster />);
    act(() => {
      expect(showError("")).toBe("");
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // Something that is refused again at once: its old message is still on its way out by then.
  it("keeps a message that comes back while it is being closed", async () => {
    const id = "the-same";
    render(<Toaster />);
    act(() => {
      showError(FIRST, id);
    });
    act(() => closeError(id));
    act(() => {
      showError(SECOND, id);
    });
    // Longer than a closed message takes to go.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 600)));

    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(SECOND);
  });

  describe("gives the focus back when a message is closed", () => {
    const CloseWith = [
      [
        "the keyboard",
        async (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Enter}"),
      ],
      [
        "the mouse",
        async (user: ReturnType<typeof userEvent.setup>) =>
          user.click(screen.getByRole("button", CLOSE)),
      ],
    ] as const;

    it.each(CloseWith)("to what had it before: closed with %s", async (_how, close) => {
      const user = userEvent.setup();
      render(
        <main tabIndex={-1}>
          <button type="button">Create</button>
        </main>,
      );
      render(<Toaster />);
      await showRefusal();
      const create = screen.getByRole("button", { name: "Create" });
      create.focus();
      screen.getByRole("button", CLOSE).focus();

      await close(user);

      expect(create).toHaveFocus();
      await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    });

    // The first button closed is where the second one was reached from.
    it("to what had it before the messages, when two are closed in a row", async () => {
      const user = userEvent.setup();
      render(
        <main tabIndex={-1}>
          <button type="button">Create</button>
        </main>,
      );
      render(<Toaster />);
      await showRefusal(FIRST);
      await showRefusal(SECOND);
      const create = screen.getByRole("button", { name: "Create" });
      create.focus();

      await user.tab();
      await user.tab();
      expect(screen.getAllByRole("button", CLOSE)[1]).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(create).toHaveFocus();

      await user.tab();
      await user.keyboard("{Enter}");
      expect(create).toHaveFocus();
      await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    });

    // Safari takes the focus away from what had it, and gives it to nothing.
    it("to what had it before, in a browser that does not focus a pressed button", async () => {
      render(
        <main tabIndex={-1}>
          <button type="button">Create</button>
        </main>,
      );
      render(<Toaster />);
      await showRefusal();
      const create = screen.getByRole("button", { name: "Create" });
      create.focus();
      const close = screen.getByRole("button", CLOSE);

      fireEvent.pointerDown(close);
      act(() => create.blur());
      fireEvent.click(close);

      expect(create).toHaveFocus();
    });

    it("to the open dialog when that cannot take it any more", async () => {
      const user = userEvent.setup();
      const dialog = (isSaving: boolean) => (
        <Modal open onClose={jest.fn()} title="Add Category">
          <button type="button" disabled={isSaving}>
            Save
          </button>
        </Modal>
      );
      render(<Toaster />);
      const { rerender } = render(dialog(false));
      await showRefusal();
      screen.getByRole("button", { name: "Save" }).focus();
      screen.getByRole("button", CLOSE).focus();
      rerender(dialog(true));

      await user.keyboard("{Enter}");

      expect(screen.getByRole("dialog")).toHaveFocus();
    });

    it("to the page when that is gone", async () => {
      const user = userEvent.setup();
      const { rerender } = render(
        <main tabIndex={-1}>
          <button type="button">Create</button>
        </main>,
      );
      render(<Toaster />);
      await showRefusal();
      screen.getByRole("button", { name: "Create" }).focus();
      screen.getByRole("button", CLOSE).focus();
      rerender(<main tabIndex={-1}>Another page</main>);

      await user.keyboard("{Enter}");

      expect(screen.getByRole("main")).toHaveFocus();
    });
  });

  // An open dialog switches off the rest of the page, and with it "Logout failed" was never read (#407).
  it("is read out and can be closed while a dialog is open, which stays open", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const { container } = render(<Toaster />);
    const { container: page } = render(<p>The page</p>);
    render(
      <Modal open onClose={onClose} title="Sign out">
        <button type="button">Cancel</button>
      </Modal>,
    );
    const cancel = await screen.findByRole("button", { name: "Cancel" });
    await waitFor(() => expect(page).toHaveAttribute("inert"));
    await showRefusal();

    expect(container.closest("[inert]")).toBeNull();
    expect(container.querySelector("[inert]")).toBeNull();
    cancel.focus();
    await user.click(screen.getByRole("button", CLOSE));

    expect(cancel).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(onClose).not.toHaveBeenCalled();
  });
});
