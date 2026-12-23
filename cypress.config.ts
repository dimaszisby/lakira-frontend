import { defineConfig } from "cypress";

import { backendFreshness } from "./cypress/support/backend-image";
import type { MailKind } from "./cypress/support/mailpit";
import { probe, tokenFromMailpit } from "./cypress/support/mailpit";

const MAILPIT_URL = process.env.E2E_MAILPIT_URL || "http://localhost:8025";

// The stack preflight refuses a backend image older than backend `dev`, or, when CI names the commit
// it built, any other backend (cypress/support/backend-image.ts).
// `node_app` is the backend's Compose `container_name`.
const BACKEND_CONTAINER = process.env.E2E_BACKEND_CONTAINER || "node_app";
const ALLOW_STALE_BACKEND = process.env.E2E_ALLOW_STALE_BACKEND === "1";
const EXPECTED_BACKEND_COMMIT = process.env.E2E_EXPECTED_BACKEND_COMMIT;
const BACKEND_URL = process.env.E2E_BACKEND_URL || "http://localhost:8001/api/v1";

/**
 * Cypress removes Content-Security-Policy headers from the app's responses by default, and with
 * the allow-list merely set to `true` it still removes `script-src`, the directive ADR-0026 is
 * about. `npm run test:e2e:csp` sets E2E_ENFORCE_CSP so the directives named here reach the
 * browser and are enforced. Off for the other suites: cypress-axe injects itself with `eval`,
 * which the production policy rightly refuses.
 */
const ENFORCED_CSP_DIRECTIVES: Cypress.experimentalCspAllowedDirectives[] = [
  "default-src",
  "script-src",
  "script-src-elem",
  "form-action",
];
const isCspEnforced = process.env.E2E_ENFORCE_CSP === "1";

export default defineConfig({
  // Public configuration goes through `expose`, read with Cypress.expose(). Nothing here is secret.
  allowCypressEnv: false,
  experimentalCspAllowList: isCspEnforced ? ENFORCED_CSP_DIRECTIVES : false,
  expose: {
    mailpitUrl: MAILPIT_URL,
    backendUrl: BACKEND_URL,
  },
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL || "http://127.0.0.1:3000",
    specPattern: "cypress/e2e/**/*.cy.{js,jsx,ts,tsx}",
    supportFile: "cypress/support/e2e.ts",
    setupNodeEvents(on) {
      on("task", {
        // Accessibility violations are printed here so a CI log names them (cypress/support/a11y.ts).
        log(message: string) {
          process.stdout.write(`${message}\n`);
          return null;
        },
        // Stack specs only (cypress/support/stack.ts).
        probe(url: string) {
          return probe(url);
        },
        mailpitToken({ email, kind }: { email: string; kind: MailKind }) {
          return tokenFromMailpit(MAILPIT_URL, email, kind);
        },
        backendFreshness() {
          return backendFreshness(
            BACKEND_CONTAINER,
            ALLOW_STALE_BACKEND,
            BACKEND_URL,
            EXPECTED_BACKEND_COMMIT,
          );
        },
      });
    },
  },
  video: true,
});
