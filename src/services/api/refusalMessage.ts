import { handleApiError } from "./handleApiError";
import { normalizeApiError } from "./normalizeApiError";

type Change = {
  /** What was to be changed, as the start of a sentence: `The category "Sport"`. */
  what: string;
  done:
    | "saved"
    | "deleted"
    | "changed"
    | "ended"
    | "sent"
    | "made"
    | "cancelled"
    | "removed"
    | "left";
  /** `what` is a plural, such as "The settings". */
  isPlural?: boolean;
  /** Why, when the form words it in its own way. */
  reason?: string;
};

const SERVER_ERROR = 500;

/**
 * Says that a change was not made, and why, to someone who no longer has the form in front of them
 * (ADR-0087). Only a 4xx is a refusal. Without an answer, or with a fault on the server, the backend
 * can have made the change, so the sentence does not claim that it did not.
 *
 * Empty for a cancelled request, which nobody needs to hear about.
 */
export const refusalMessage = (
  error: unknown,
  { what, done, isPlural = false, reason = handleApiError(error).join(", ") }: Change,
): string => {
  if (!reason) return "";

  const { status } = normalizeApiError(error);
  const isRefused = status !== undefined && status < SERVER_ERROR;
  const outcome = isRefused ? `${isPlural ? "were" : "was"} not` : "may not have been";
  return `${what} ${outcome} ${done}. ${reason}`;
};
