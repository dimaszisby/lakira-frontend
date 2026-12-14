/**
 * @jest-environment node
 */

import type { NextConfig } from "next";

// Loaded inside the case, as `src/lib/__tests__/csp.test.ts` does: the config reads the
// environment once, when it is imported.
const loadConfig = (): NextConfig => {
  let config!: NextConfig;
  jest.isolateModules(() => {
    config = (require("../../next.config") as { default: NextConfig }).default;
  });
  return config;
};

describe("next.config.ts", () => {
  // Pages sent `X-Powered-By: Next.js` (audit 2026-11-28, S-29, #254). Next adds the header
  // unless this is false; `cypress/e2e/public/server-surface.cy.ts` checks the responses.
  it("turns off the X-Powered-By header", () => {
    expect(loadConfig().poweredByHeader).toBe(false);
  });
});
