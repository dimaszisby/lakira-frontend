import type { AxiosRequestConfig, InternalAxiosRequestConfig } from "axios";
import { AxiosError, AxiosHeaders } from "axios";

import api from "@/services/api/api";

/**
 * The one place that sends a request again (ADR-0077). Each case answers every request the same way
 * and looks two seconds later, which is as long as a user waits for the error.
 */
const NO_CONNECTION = "no connection";
type Answer = { status: number; headers?: Record<string, string> } | typeof NO_CONNECTION;

const answering = (answer: Answer) =>
  jest.fn((config: InternalAxiosRequestConfig) => {
    if (answer === NO_CONNECTION) {
      return Promise.reject(new AxiosError("Network Error", AxiosError.ERR_NETWORK, config));
    }
    const { status, headers = {} } = answer;
    const response = {
      status,
      statusText: "",
      headers: new AxiosHeaders(headers),
      config,
      data: {},
    };
    return Promise.reject(
      new AxiosError("Refused", AxiosError.ERR_BAD_RESPONSE, config, null, response),
    );
  });

const send = async (answer: Answer, config: AxiosRequestConfig = {}) => {
  const adapter = answering(answer);
  const failed = jest.fn();
  api.request({ url: "/metrics", ...config, adapter }).catch(failed);
  await jest.advanceTimersByTimeAsync(2000);
  return { requests: adapter.mock.calls.length, hasFailed: failed.mock.calls.length === 1 };
};

const SAVE = { method: "post", data: { name: "Weight" } };
const SAVE_WITH_KEY = { ...SAVE, headers: { "Idempotency-Key": "one-save" } };
const FOUR_TIMES = { requests: 4, hasFailed: true };
const ONCE = { requests: 1, hasFailed: true };

describe("sending a request again", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each<Answer>([{ status: 500 }, { status: 502 }, { status: 503 }, NO_CONNECTION])(
    "tries three more times within two seconds when the answer is %j",
    async (answer) => {
      expect(await send(answer)).toEqual(FOUR_TIMES);
    },
  );

  it.each([400, 401, 403, 404, 409, 422, 429])(
    "fails at once when the request is refused with a %i",
    async (status) => {
      expect(await send({ status })).toEqual(ONCE);
    },
  );

  // The backend's limits run for up to 15 minutes, and the page said "loading" for all of it.
  it.each([429, 503])("does not wait as long as a %i says", async (status) => {
    const { hasFailed } = await send({ status, headers: { "retry-after": "900" } });

    expect(hasFailed).toBe(true);
  });

  it("does not repeat a save, which may have worked", async () => {
    expect(await send({ status: 503 }, SAVE)).toEqual(ONCE);
    expect(await send(NO_CONNECTION, SAVE)).toEqual(ONCE);
  });

  it("repeats a save that carries an idempotency key, unless it is refused", async () => {
    expect(await send({ status: 503 }, SAVE_WITH_KEY)).toEqual(FOUR_TIMES);
    expect(await send({ status: 429 }, SAVE_WITH_KEY)).toEqual(ONCE);
  });

  it("goes on with the answer of a later try", async () => {
    const adapter = answering({ status: 503 });
    const rows = { status: 200, statusText: "OK", headers: {}, data: "rows" };
    const respond = jest
      .fn((config: InternalAxiosRequestConfig) => Promise.resolve({ ...rows, config }))
      .mockImplementationOnce(adapter);

    const response = api.get("/metrics", { adapter: respond });
    await jest.advanceTimersByTimeAsync(2000);

    await expect(response).resolves.toMatchObject({ data: "rows" });
    expect(respond).toHaveBeenCalledTimes(2);
  });
});
