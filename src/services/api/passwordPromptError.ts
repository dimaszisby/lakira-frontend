import axios from "axios";

import { isRecord } from "@/utils/type-guards";

import { handleApiError } from "./handleApiError";

export type PasswordPromptError = {
  /** For the current-password field. */
  onField: string;
  /** For the form as a whole. */
  onForm: string;
};

export type ChangePasswordError = {
  /** For the current-password field. */
  onCurrentPassword: string;
  /** For the new-password field. */
  onNewPassword: string;
  /** For the form as a whole. */
  onForm: string;
};

export type ChangeEmailError = {
  /** For the current-password field. */
  onCurrentPassword: string;
  /** For the field with the new address. */
  onEmail: string;
  /** For the form as a whole. */
  onForm: string;
};

const responseOf = (error: unknown) =>
  axios.isAxiosError<unknown>(error) ? error.response : undefined;

/** What a 400 says about one field, or an empty string. */
const fieldMessage = (error: unknown, name: "currentPassword" | "password" | "email"): string => {
  const response = responseOf(error);
  const data = response?.status === 400 ? response.data : undefined;
  const errors = isRecord(data) && Array.isArray(data.errors) ? (data.errors as unknown[]) : [];
  // The backend names the field bare for a wrong password, and with `body.` for a malformed one.
  const match = errors
    .filter(isRecord)
    .find(({ field }) => field === name || field === `body.${name}`);
  return typeof match?.message === "string" ? match.message : "";
};

const waitMessage = (retryAfter: unknown): string => {
  const seconds = Number(retryAfter);
  // The backend sends seconds. Anything else, the date form included, is left to its own words.
  if (!Number.isFinite(seconds) || seconds <= 0) return "";

  const minutes = Math.ceil(seconds / 60);
  return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
};

/**
 * What to show when an action that asks for the current password is refused: a wrong password on its
 * field, and how long to wait after too many. Everything else goes to the form, in the words
 * `handleApiError` gives it.
 */
export const passwordPromptError = (error: unknown): PasswordPromptError => {
  if (!error) return { onField: "", onForm: "" };

  const onField = fieldMessage(error, "currentPassword");
  if (onField) return { onField, onForm: "" };

  const response = responseOf(error);
  const wait = response?.status === 429 ? waitMessage(response.headers["retry-after"]) : "";
  return { onField: "", onForm: wait || handleApiError(error).join(", ") };
};

/**
 * The same for the form that changes the password, which has a second field the backend can refuse:
 * the new password must differ from the current one (#355).
 */
export const changePasswordError = (error: unknown): ChangePasswordError => {
  const onNewPassword = fieldMessage(error, "password");
  const { onField, onForm } = passwordPromptError(error);
  return { onCurrentPassword: onField, onNewPassword, onForm: onNewPassword ? "" : onForm };
};

/**
 * The same for the form that changes the email address. A 409 names no field, and it is about the
 * address: another account uses it (#418).
 */
export const changeEmailError = (error: unknown): ChangeEmailError => {
  const { onField, onForm } = passwordPromptError(error);
  const isConflict = responseOf(error)?.status === 409;
  const onEmail = fieldMessage(error, "email") || (isConflict ? onForm : "");
  return { onCurrentPassword: onField, onEmail, onForm: onEmail ? "" : onForm };
};
