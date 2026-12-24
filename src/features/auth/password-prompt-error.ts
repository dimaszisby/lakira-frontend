import axios from "axios";

import { handleApiError } from "@/services/api/handleApiError";
import { isRecord } from "@/utils/type-guards";

/** The backend names the field bare for a wrong password, and with `body.` for a malformed one. */
const CURRENT_PASSWORD_FIELDS = new Set<unknown>(["currentPassword", "body.currentPassword"]);

export type PasswordPromptError = {
  /** For the current-password field. */
  onField: string;
  /** For the form as a whole. */
  onForm: string;
};

const currentPasswordMessage = (data: unknown): string => {
  const errors = isRecord(data) && Array.isArray(data.errors) ? (data.errors as unknown[]) : [];
  const match = errors.filter(isRecord).find(({ field }) => CURRENT_PASSWORD_FIELDS.has(field));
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

  const response = axios.isAxiosError<unknown>(error) ? error.response : undefined;
  const onField = response?.status === 400 ? currentPasswordMessage(response.data) : "";
  if (onField) return { onField, onForm: "" };

  const wait = response?.status === 429 ? waitMessage(response.headers["retry-after"]) : "";
  return { onField: "", onForm: wait || handleApiError(error).join(", ") };
};
