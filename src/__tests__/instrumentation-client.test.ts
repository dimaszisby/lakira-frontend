import { z } from "zod";

import { reportClientError } from "@/lib/monitoring/report-client-error";
import { isNavigationOnItsWay } from "@/lib/navigation-on-its-way";

jest.mock("@/lib/monitoring/report-client-error", () => ({ reportClientError: jest.fn() }));

const mockReport = reportClientError as jest.MockedFunction<typeof reportClientError>;

/** jsdom has no PromiseRejectionEvent; the listener only reads `reason`. */
const rejection = (reason: unknown): Event =>
  Object.assign(new Event("unhandledrejection"), { reason });

describe("instrumentation-client", () => {
  beforeAll(async () => {
    await import("../instrumentation-client");
  });

  beforeEach(() => {
    mockReport.mockClear();
  });

  it("turns off zod's eval-based fast path before any schema is built", () => {
    // zod 4 probes `new Function` to compile object parsers, and the Content
    // Security Policy reports that as a `script-src` eval violation on every
    // page (kit `zod-4-upgrade`, D-03). `npm run test:e2e:csp` is the proof in
    // a browser; this pins the switch.
    expect(z.config().jitless).toBe(true);
  });

  it("reports an uncaught error", () => {
    const error = new Error("boom");

    window.dispatchEvent(new ErrorEvent("error", { error, message: error.message }));

    expect(mockReport).toHaveBeenCalledWith(error, "uncaught");
  });

  it("ignores an error event with no Error object", () => {
    // A cross-origin script, or the ResizeObserver loop notice.
    window.dispatchEvent(new ErrorEvent("error", { message: "Script error." }));

    expect(mockReport).not.toHaveBeenCalled();
  });

  it("reports an unhandled promise rejection with its reason", () => {
    const reason = new Error("rejected");

    window.dispatchEvent(rejection(reason));

    expect(mockReport).toHaveBeenCalledWith(reason, "unhandled-rejection");
  });

  it("notes a navigation when Next says that it starts", async () => {
    // Next looks the function up by this name. `cypress/e2e/stack/list-search.cy.ts` shows that it does.
    const { onRouterTransitionStart } = await import("../instrumentation-client");

    onRouterTransitionStart("/metrics/new", "push");

    expect(isNavigationOnItsWay()).toBe(true);
  });

  it("forgets the navigation when the browser brings back a page it had kept", async () => {
    const { onRouterTransitionStart } = await import("../instrumentation-client");
    onRouterTransitionStart("/metrics/new", "push");

    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false }));
    expect(isNavigationOnItsWay()).toBe(true);

    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    expect(isNavigationOnItsWay()).toBe(false);
  });
});
