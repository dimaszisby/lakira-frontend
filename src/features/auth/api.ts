import api from "@/services/api/api";
import { withApiErrorHandling } from "@/services/api/withApiErrorHandling";
import type { components } from "@/types/api/generated/lakira-backend";
import type { ChangeEmailInput, ChangePasswordInput } from "@/types/api/zod-user.schema";
import type ApiResponse from "@/types/generics/ApiResponse";
import { unwrap } from "@/types/generics/ApiResponse";
import type { RequestOpts } from "@/types/generics/RequestOpts";

/**
 * Account-lifecycle calls: email verification, password reset and change, and the user's sessions.
 *
 * Login, register and logout still live in `src/services/api/auth.api.ts`,
 * which predates the feature-module convention and uses raw try/catch with
 * `console.error`. `.claude/rules/data-access.md` marks it legacy and says not
 * to copy it, so these follow the convention instead:
 * `withApiErrorHandling` + `unwrap`.
 */

type Acknowledgement = { message?: string };

/**
 * Confirm an email address with the token from a verification link.
 *
 * Unauthenticated: the user clicks this from their inbox, usually in a browser
 * with no session.
 */
export const verifyEmail = (token: string, opts?: RequestOpts) =>
  withApiErrorHandling(
    () =>
      api.post<ApiResponse<Acknowledgement>>("/auth/verify-email", { token }, opts).then(unwrap),
    "verifyEmail",
  );

/**
 * Ask for a new verification email.
 *
 * Requires a session — the backend resolves the address from the token rather
 * than accepting one, so this cannot be used to spray mail at arbitrary
 * addresses.
 */
export const resendVerificationEmail = (opts?: RequestOpts) =>
  withApiErrorHandling(
    () =>
      api
        .post<ApiResponse<Acknowledgement>>("/auth/resend-verification", undefined, opts)
        .then(unwrap),
    "resendVerificationEmail",
  );

/**
 * Start a password reset.
 *
 * The backend answers identically whether or not the address exists, so the
 * response must never be used to tell the user which case they are in — that
 * would turn this into an account-enumeration oracle.
 */
export const requestPasswordReset = (email: string, opts?: RequestOpts) =>
  withApiErrorHandling(
    () =>
      api.post<ApiResponse<Acknowledgement>>("/auth/forgot-password", { email }, opts).then(unwrap),
    "requestPasswordReset",
  );

export type ResetPasswordInput = {
  token: string;
  password: string;
  passwordConfirmation: string;
};

/** Complete a password reset with the token from the emailed link. */
export const resetPassword = (input: ResetPasswordInput, opts?: RequestOpts) =>
  withApiErrorHandling(
    () => api.post<ApiResponse<Acknowledgement>>("/auth/reset-password", input, opts).then(unwrap),
    "resetPassword",
  );

type ChangePasswordRequest = components["schemas"]["ChangePasswordRequest"];

/**
 * The form's values are the contract's request, field for field: a field the
 * backend adds, drops or renames fails typecheck here rather than at runtime.
 */
type SameShape<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const formMatchesContract: SameShape<ChangePasswordInput, ChangePasswordRequest> = true;
void formMatchesContract;

type ChangeEmailRequest = components["schemas"]["ChangeEmailRequest"];
const emailFormMatchesContract: SameShape<ChangeEmailInput, ChangeEmailRequest> = true;
void emailFormMatchesContract;

/**
 * Change the signed-in user's password.
 *
 * On success the backend ends every other session and sends this one a new
 * refresh cookie, which the proxy re-issues on this origin like any other.
 */
export const changePassword = (input: ChangePasswordInput, opts?: RequestOpts) =>
  withApiErrorHandling(
    () =>
      api
        .post<
          ApiResponse<Acknowledgement>
        >("/auth/change-password", input satisfies ChangePasswordRequest, opts)
        .then(unwrap),
    "changePassword",
  );

/**
 * Ask to change the signed-in user's email address. It stays the same until the link that the
 * backend sends to the new one is opened (lakira-backend ADR-0099).
 */
export const changeEmail = (input: ChangeEmailInput, opts?: RequestOpts) =>
  withApiErrorHandling(
    () =>
      api
        .post<
          ApiResponse<Acknowledgement>
        >("/auth/change-email", input satisfies ChangeEmailRequest, opts)
        .then(unwrap),
    "changeEmail",
  );

/**
 * Complete that change with the token from the emailed link.
 *
 * Needs no session: the link may be opened on another device (ADR-0053).
 */
export const confirmEmailChange = (token: string, opts?: RequestOpts) =>
  withApiErrorHandling(
    () =>
      api
        .post<ApiResponse<Acknowledgement>>("/auth/confirm-email-change", { token }, opts)
        .then(unwrap),
    "confirmEmailChange",
  );

/** One place the user is signed in. `userAgent` is text the client chose: show it as text. */
export type Session = components["schemas"]["Session"];

type EndSessionRequest = components["schemas"]["EndSessionRequest"];

/** The user's open sessions in every organization: their own first, then the most recently used. */
export const listSessions = (opts?: RequestOpts) =>
  withApiErrorHandling(
    () =>
      api
        .get<ApiResponse<{ sessions: Session[] }>>("/auth/sessions", opts)
        .then((response) => unwrap(response).sessions),
    "listSessions",
  );

/**
 * End one of the user's other sessions. It cannot renew itself from then on, but the access token it
 * holds works until it expires, up to 15 minutes later (lakira-backend ADR-0131).
 *
 * Not for the user's own: signing out ends that one and clears its cookies too.
 */
export const endSession = (id: string, input: EndSessionRequest, opts?: RequestOpts) =>
  withApiErrorHandling(
    () =>
      api
        .post<
          ApiResponse<Acknowledgement>
        >(`/auth/sessions/${encodeURIComponent(id)}/end`, input, opts)
        .then(unwrap),
    "endSession",
  );

/** End every session but the user's own, which the refresh cookie names (ADR-0073). */
export const endOtherSessions = (input: EndSessionRequest, opts?: RequestOpts) =>
  withApiErrorHandling(
    () =>
      api.post<ApiResponse<Acknowledgement>>("/auth/sessions/end-others", input, opts).then(unwrap),
    "endOtherSessions",
  );
