import { toast } from "react-hot-toast";

/**
 * Tells an error outside the page, at the top of whatever page the user is on. It stays until they
 * close it, and a screen reader reads it out at once, also over an open dialog (ADR-0087).
 *
 * For an error with nowhere else to go. One that belongs to a form or a list is shown there.
 * Returns the id of the message, for `closeError`.
 */
export const showError = (message: string): string =>
  toast.error(message, { ariaProps: { role: "alert", "aria-live": "assertive" } });

export const closeError = (id: string): void => toast.dismiss(id);
