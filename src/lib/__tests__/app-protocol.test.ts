import { protocolOf } from "../app-protocol";

describe("protocolOf", () => {
  it.each([
    ["https://app.example.test", "https"],
    ["http://localhost:3000", "http"],
    ["HTTP://LOCALHOST:3000", "http"],
  ])("reads %s as %s", (origin, expected) => {
    expect(protocolOf(origin)).toBe(expected);
  });

  it.each(["http://", "foo bar", "https://exa mple.com", "http://[::1", "ftp://app.test"])(
    "reads %s as https rather than throwing",
    (origin) => {
      expect(protocolOf(origin)).toBe("https");
    },
  );
});
