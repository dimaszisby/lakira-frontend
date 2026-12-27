import { toast } from "react-hot-toast";

/**
 * Tells an error outside the page, at the top of whatever page the user is on. It stays until they
 * close it, and a screen reader reads it out at once, also over an open dialog (ADR-0087).
 *
 * For an error with nowhere else to go. One that belongs to a form is shown there. An empty text shows
 * nothing.
 *
 * Returns the id of the message, for `closeError`. Give an `id` of your own for something that can be
 * tried again: closing it first keeps an old message from contradicting the new try.
 */
export const showError = (message: string, id?: string): string =>
  message
    ? toast.error(message, { id, ariaProps: { role: "alert", "aria-live": "assertive" } })
    : "";

export const closeError = (id: string): void => toast.dismiss(id);

/** For signing in: a message can name what the last user of this browser did (ADR-0088). */
export const closeAllMessages = (): void => toast.dismiss();
