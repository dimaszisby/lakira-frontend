import type { AxiosResponse } from "axios";
import { AxiosError, AxiosHeaders } from "axios";

import { changeEmailError, changePasswordError, passwordPromptError } from "../passwordPromptError";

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

const RETRY_AFTER = "retry-after";
const CURRENT = "currentPassword";
const EMPTY = "is empty with no error";
const ONE_MINUTE = "Too many attempts. Try again in 1 minute.";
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

  it(EMPTY, () => {
    expect(passwordPromptError(null)).toEqual(NOTHING);
  });

  // The backend names the field bare for a wrong password, and with "body." for a malformed one.
  it.each([CURRENT, "body.currentPassword"])("puts an error on %s on the field", (field) => {
    const error = refusal(400, {
      status: "fail",
      message: INVALID,
      errors: [{ field, message: WRONG }],
    });
    expect(passwordPromptError(error)).toEqual({ onField: WRONG, onForm: "" });
  });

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
    ["60", ONE_MINUTE],
    ["1", ONE_MINUTE],
  ])("says how long to wait for a Retry-After of %s seconds", (seconds, onForm) => {
    const error = refusal(429, TOO_MANY, { [RETRY_AFTER]: seconds });
    expect(passwordPromptError(error)).toEqual({ onField: "", onForm });
  });

  it.each([undefined, "0", "soon"])(
    "shows the backend's words for a Retry-After of %j",
    (value) => {
      const error = refusal(429, TOO_MANY, value === undefined ? {} : { [RETRY_AFTER]: value });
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

  it(EMPTY, () => {
    expect(changePasswordError(null)).toEqual(NO_ERROR);
  });

  it.each(["password", "body.password"])("puts an error on %s on the new password", (field) => {
    const error = invalid({ field, message: SAME });
    expect(changePasswordError(error)).toEqual({ ...NO_ERROR, onNewPassword: SAME });
  });

  it("puts a wrong current password on the current one", () => {
    const error = invalid({ field: CURRENT, message: WRONG });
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
    expect(changePasswordError(refusal(429, TOO_MANY, { [RETRY_AFTER]: "900" }))).toEqual({
      ...NO_ERROR,
      onForm: "Too many attempts. Try again in 15 minutes.",
    });
  });
});

describe("changeEmailError", () => {
  const IN_USE = "Email already in use";
  const NO_ERROR = { onCurrentPassword: "", onEmail: "", onForm: "" };

  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it(EMPTY, () => {
    expect(changeEmailError(null)).toEqual(NO_ERROR);
  });

  it("puts what is wrong with the address on its field, and a wrong password on the other", () => {
    const errors = [{ field: "email", message: "The new email must differ from the current one" }];
    expect(changeEmailError(refusal(400, { message: INVALID, errors }))).toEqual({
      ...NO_ERROR,
      onEmail: errors[0].message,
    });
    const wrong = [{ field: CURRENT, message: WRONG }];
    expect(changeEmailError(refusal(400, { message: INVALID, errors: wrong }))).toEqual({
      ...NO_ERROR,
      onCurrentPassword: WRONG,
    });
  });

  it("puts a conflict on the address, which another account uses", () => {
    expect(changeEmailError(refusal(409, { message: IN_USE }))).toEqual({
      ...NO_ERROR,
      onEmail: IN_USE,
    });
  });

  it("leaves the wait after too many attempts to the form", () => {
    expect(changeEmailError(refusal(429, TOO_MANY, { [RETRY_AFTER]: "60" }))).toEqual({
      ...NO_ERROR,
      onForm: ONE_MINUTE,
    });
  });
});
