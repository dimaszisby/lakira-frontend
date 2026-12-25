import { listStatus } from "@/utils/list-status";

const SETTLED = { isPending: false, isFetching: false, isError: false };

describe("listStatus", () => {
  it("is filled whenever there are rows, whatever a later request does", () => {
    const items = ["row"];
    expect(listStatus({ ...SETTLED, items })).toBe("filled");
    expect(listStatus({ ...SETTLED, isFetching: true, items })).toBe("filled");
    expect(listStatus({ ...SETTLED, isError: true, items })).toBe("filled");
  });

  it("is loading until there is an answer", () => {
    expect(listStatus({ ...SETTLED, isPending: true, isFetching: true, items: [] })).toBe(
      "loading",
    );
  });

  it("is loading, not empty, while the request is paused without a connection", () => {
    expect(listStatus({ ...SETTLED, isPending: true, items: [] })).toBe("loading");
  });

  it("is loading while a failed or an empty list is asked for again", () => {
    expect(listStatus({ ...SETTLED, isFetching: true, isError: true, items: [] })).toBe("loading");
    expect(listStatus({ ...SETTLED, isFetching: true, items: [] })).toBe("loading");
  });

  it("is an error, not empty, when the request failed", () => {
    expect(listStatus({ ...SETTLED, isError: true, items: [] })).toBe("error");
  });

  it("is empty only when the answer had no rows", () => {
    expect(listStatus({ ...SETTLED, items: [] })).toBe("empty");
  });
});
