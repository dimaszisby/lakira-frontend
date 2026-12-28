import { AxiosError, AxiosHeaders, CanceledError } from "axios";

import { refusalMessage } from "../refusalMessage";

const errorWith = (status?: number, message = "Not now") => {
  const config = { headers: new AxiosHeaders() };
  const response =
    status === undefined
      ? undefined
      : { status, statusText: "", headers: {}, config, data: { status: "error", message } };
  return new AxiosError("Request failed", undefined, config, undefined, response);
};
const CATEGORY = { what: 'The category "Sport"', done: "saved" } as const;

describe("refusalMessage", () => {
  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it.each([400, 401, 409, 429])("says that nothing was saved, and why, after a %i", (status) => {
    expect(refusalMessage(errorWith(status), CATEGORY)).toBe(
      'The category "Sport" was not saved. Not now',
    );
  });

  it("follows what was to be done, and a plural", () => {
    const error = errorWith(400);

    expect(refusalMessage(error, { what: "The log", done: "deleted" })).toBe(
      "The log was not deleted. Not now",
    );
    expect(refusalMessage(error, { what: "The settings", done: "saved", isPlural: true })).toBe(
      "The settings were not saved. Not now",
    );
  });

  it("takes the reason in the words of the form", () => {
    const change = { what: "The password", done: "changed", reason: "It is incorrect" } as const;

    expect(refusalMessage(errorWith(400, "Validation failed"), change)).toBe(
      "The password was not changed. It is incorrect",
    );
    expect(refusalMessage(new CanceledError(), { ...change, reason: "" })).toBe("");
  });

  // The backend can have made the change when its answer is lost.
  it.each([
    ["no answer", undefined, "We couldn't reach the server."],
    ["a fault on the server", 500, "Something went wrong on our side."],
    ["a proxy that got no answer", 502, "Something went wrong on our side."],
  ])("does not claim that nothing was saved after %s", (_case, status, reason) => {
    const message = refusalMessage(errorWith(status), CATEGORY);

    expect(message).toContain(`The category "Sport" may not have been saved. ${reason}`);
  });

  it("says nothing about a cancelled request", () => {
    expect(refusalMessage(new CanceledError(), CATEGORY)).toBe("");
  });
});
