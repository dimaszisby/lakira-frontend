import type { AxiosResponse } from "axios";
import { AxiosError, AxiosHeaders } from "axios";

import { changePasswordError, passwordPromptError } from "../password-prompt-error";

/** Header names in lower case, as Axios gives them in a browser. */
const refusal = (status: number, data: unknown, headers: Record<string, string> = {}) => {
  const config = { headers: new AxiosHeaders() };
  const response: AxiosResponse = {
    status,
    data,
    headers: new AxiosHeaders(headers),
    statusText: "",
    config,
  };
  return new AxiosError("Request failed", undefined, config, undefined, response);
};

const WRONG = "Current password is incorrect";
const INVALID = "Validation failed";
const TOO_MANY = {
  status: "fail",
  message: "Too many incorrect passwords. Please try again later.",
};
const NOTHING = { onField: "", onForm: "" };

describe("passwordPromptError", () => {
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("is empty with no error", () => {
    expect(passwordPromptError(null)).toEqual(NOTHING);
  });

  // The backend names the field bare for a wrong password, and with "body." for a malformed one.
  it.each(["currentPassword", "body.currentPassword"])(
    "puts an error on %s on the field",
    (field) => {
      const error = refusal(400, {
        status: "fail",
        message: INVALID,
        errors: [{ field, message: WRONG }],
      });
      expect(passwordPromptError(error)).toEqual({ onField: WRONG, onForm: "" });
    },
  );

  it("leaves an error on another field to the form", () => {
    const error = refusal(400, {
      status: "fail",
      message: INVALID,
      errors: [{ field: "id", message: "Invalid id" }],
    });
    expect(passwordPromptError(error)).toEqual({
      onField: "",
      onForm: "Validation failed, Invalid id",
    });
  });

  it.each([
    ["900", "Too many attempts. Try again in 15 minutes."],
    ["61", "Too many attempts. Try again in 2 minutes."],
    ["60", "Too many attempts. Try again in 1 minute."],
    ["1", "Too many attempts. Try again in 1 minute."],
  ])("says how long to wait for a Retry-After of %s seconds", (seconds, onForm) => {
    const error = refusal(429, TOO_MANY, { "retry-after": seconds });
    expect(passwordPromptError(error)).toEqual({ onField: "", onForm });
  });

  it.each([undefined, "0", "soon"])(
    "shows the backend's words for a Retry-After of %j",
    (value) => {
      const error = refusal(429, TOO_MANY, value === undefined ? {} : { "retry-after": value });
      expect(passwordPromptError(error)).toEqual({ onField: "", onForm: TOO_MANY.message });
    },
  );

  it("hides what a 500 says, as every other error does", () => {
    const { onForm } = passwordPromptError(refusal(500, { message: "relation does not exist" }));
    expect(onForm).toBe("Something went wrong on our side. Please try again later.");
  });
});

describe("changePasswordError", () => {
  const SAME = "The new password must differ from the current one";
  const NO_ERROR = { onCurrentPassword: "", onNewPassword: "", onForm: "" };
  const invalid = (...errors: { field: string; message: string }[]) =>
    refusal(400, { status: "fail", message: INVALID, errors });

  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("is empty with no error", () => {
    expect(changePasswordError(null)).toEqual(NO_ERROR);
  });

  it.each(["password", "body.password"])("puts an error on %s on the new password", (field) => {
    const error = invalid({ field, message: SAME });
    expect(changePasswordError(error)).toEqual({ ...NO_ERROR, onNewPassword: SAME });
  });

  it("puts a wrong current password on the current one", () => {
    const error = invalid({ field: "currentPassword", message: WRONG });
    expect(changePasswordError(error)).toEqual({ ...NO_ERROR, onCurrentPassword: WRONG });
  });

  it("gives each field its own error when both are refused", () => {
    const error = invalid(
      { field: "body.currentPassword", message: WRONG },
      { field: "body.password", message: SAME },
    );
    expect(changePasswordError(error)).toEqual({
      onCurrentPassword: WRONG,
      onNewPassword: SAME,
      onForm: "",
    });
  });

  it("leaves an error on another field, and the wait after too many, to the form", () => {
    expect(changePasswordError(invalid({ field: "id", message: "Invalid id" }))).toEqual({
      ...NO_ERROR,
      onForm: "Validation failed, Invalid id",
    });
    expect(changePasswordError(refusal(429, TOO_MANY, { "retry-after": "900" }))).toEqual({
      ...NO_ERROR,
      onForm: "Too many attempts. Try again in 15 minutes.",
    });
  });
});
