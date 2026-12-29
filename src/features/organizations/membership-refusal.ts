import { httpStatusFrom } from "@/services/api/http-status";

export const ONLY_OWNER =
  "You are the only owner. To step down or leave, make someone else an owner first.";

/** A dialog was closed, and what it was about has gone from the list behind it. */
export const LIST_CHANGED = "The list has changed meanwhile.";

const SERVER_ERROR = 500;

/**
 * Why a change to a member can no longer be made from here, or an empty string when trying again can
 * help. The page was out of date: another owner changed something, or another tab opened another
 * organization. The backend's answer does not say which, so the words hold for both. The dialog closes
 * then.
 */
export const outdatedReason = (error: unknown, isOwn = false): string => {
  switch (httpStatusFrom(error)) {
    case 403:
      return "Only an owner can do this, and you are not an owner of the organization that is open now.";
    case 404:
      return isOwn
        ? "This page is out of date: another organization is open now."
        : "This page is out of date: they are no longer a member, or another organization is open now.";
    default:
      return "";
  }
};

/**
 * No answer came, or a fault on the server: the change may have been made all the same. A refusal of
 * the next try can then be because of it, so nobody may say that the change was not made.
 */
export const isUnanswered = (error: unknown): boolean => {
  const status = httpStatusFrom(error);
  return status === undefined || status >= SERVER_ERROR;
};
