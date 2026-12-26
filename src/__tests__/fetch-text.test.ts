/**
 * @jest-environment node
 */

// How the contract check downloads the backend's spec (#377). The check itself, and what it prints,
// is in `sync-openapi-spec.test.ts`.
import { fetchText } from "../../scripts/api/fetch-text";

const URL = "https://files.example.com/openapi.json";
const NO_WAITS = [0, 0, 0];
const TRIES = NO_WAITS.length + 1;
const TEXT = '{"paths":{}}';

const file = () => new Response(TEXT);
const refused = (status: number, statusText = "") => new Response("busy", { status, statusText });
const dropped = () => new TypeError("fetch failed", { cause: new Error("other side closed") });
const brokenOff = () =>
  new Response(
    new ReadableStream({
      start: (controller) => {
        controller.enqueue(new TextEncoder().encode('{"pa'));
        controller.error(new TypeError("terminated"));
      },
    }),
  );

describe("fetchText", () => {
  const fetchMock = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
  const realFetch = global.fetch;

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = realFetch;
  });

  it("asks once when the file comes", async () => {
    fetchMock.mockResolvedValueOnce(file());

    await expect(fetchText(URL)).resolves.toBe(TEXT);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([408, 429, 500, 503])("asks again after a %d, and says why and when", async (status) => {
    const onRetry = jest.fn();
    fetchMock.mockResolvedValueOnce(refused(status, "Try later")).mockResolvedValueOnce(file());

    await expect(fetchText(URL, { waits: NO_WAITS, onRetry })).resolves.toBe(TEXT);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onRetry.mock.calls).toEqual([[new Error(`HTTP ${status} Try later`), 0]]);
  });

  it("asks again when the connection drops, and when the download breaks off", async () => {
    fetchMock
      .mockRejectedValueOnce(dropped())
      .mockResolvedValueOnce(brokenOff())
      .mockResolvedValueOnce(file());

    await expect(fetchText(URL, { waits: NO_WAITS })).resolves.toBe(TEXT);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("gives each try a time limit of its own", async () => {
    fetchMock.mockRejectedValueOnce(dropped()).mockResolvedValueOnce(file());
    await fetchText(URL, { waits: NO_WAITS });

    const [first, second] = fetchMock.mock.calls.map(([, init]) => init?.signal);
    expect(first).toBeInstanceOf(AbortSignal);
    expect(second).toBeInstanceOf(AbortSignal);
    expect(second).not.toBe(first);
  });

  it("gives up after four tries, with the last failure", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(refused(503, "max_conn reached")));

    await expect(fetchText(URL, { waits: NO_WAITS })).rejects.toThrow("HTTP 503 max_conn reached");
    expect(fetchMock).toHaveBeenCalledTimes(TRIES);
  });

  it.each([401, 403, 404])("does not ask again after a %d", async (status) => {
    fetchMock.mockImplementation(() => Promise.resolve(refused(status)));

    await expect(fetchText(URL, { waits: NO_WAITS })).rejects.toThrow(`HTTP ${status}`);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
