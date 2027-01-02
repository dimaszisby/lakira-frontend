/** @jest-environment node */
import type { AxiosAdapter } from "axios";
import { AxiosHeaders } from "axios";

import api from "@/src/services/api/api";

import { getDashboardVisualizations, getMetricVisualization } from "../api";
import type { VizQuery } from "../types";

/**
 * The dashboard page calls these on the server, where a module is shared by every user of the
 * process. Nothing they keep may outlive the call (ADR-0093).
 */
const QUERY: VizQuery = { last: "30d", bucket: "1d" };

const READS = [
  [
    "the dashboard",
    (headers: Record<string, string>) => getDashboardVisualizations(QUERY, { headers }),
  ],
  [
    "one metric",
    (headers: Record<string, string>) => getMetricVisualization("metric-1", QUERY, { headers }),
  ],
] as const;

const as = (user: string) => ({ Cookie: user });

/**
 * A backend whose answer depends on who asks. It answers 304 to a validator that still holds, and
 * `hold` keeps back its next answer until the returned function is called.
 */
const startBackend = () => {
  let held: Promise<void> | null = null;

  const adapter: AxiosAdapter = async (config) => {
    const wait = held;
    held = null;
    await wait;

    const user = String(config.headers.get("Cookie"));
    const isUnchanged = config.headers.get("If-None-Match") === user;
    return {
      config,
      status: isUnchanged ? 304 : 200,
      statusText: "",
      headers: new AxiosHeaders({ etag: user }),
      data: isUnchanged ? "" : { status: "success", data: { owner: user } },
    };
  };

  const hold = () => {
    let release = () => {};
    held = new Promise<void>((resolve) => {
      release = resolve;
    });
    return release;
  };

  return { adapter, hold };
};

describe.each(READS)("reading %s on the server", (_, read) => {
  const originalAdapter = api.defaults.adapter;
  afterEach(() => {
    api.defaults.adapter = originalAdapter;
  });

  it("gives each user their own answer, also when two users ask at once", async () => {
    const { adapter, hold } = startBackend();
    api.defaults.adapter = adapter;
    await read(as("ana"));

    const release = hold();
    const anaAgain = read(as("ana"));
    // Let the first request reach the backend before the second one starts.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const ben = await read(as("ben"));
    release();

    expect(ben).toEqual({ owner: "ben" });
    await expect(anaAgain).resolves.toEqual({ owner: "ana" });
  });
});
