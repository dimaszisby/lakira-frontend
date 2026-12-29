import type { CyHttpMessages } from "cypress/types/net-stubbing";

import { CATEGORY_DEFAULTS } from "../../../src/features/metric-categories/constants";
import {
  BUSY,
  hold,
  holdChanges,
  pressEnter,
  pressKeepsFocus,
  REFUSED,
  refuseHeld,
} from "../../support/focus";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// WCAG 2.4.3 on the forms and the other buttons of a signed-in user (#385). The signed-out ones are
// in `cypress/e2e/public/form-focus.cy.ts`. Needs the local stack: `npm run test:e2e:stack`.
type Created = { data: { id: string } };

type Dialog = {
  label: string;
  path: () => string;
  fields?: Record<string, string>;
  /** The field in which Enter is pressed as well. */
  field?: string;
  hasDelete?: boolean;
};

const THEME = "light";
const ACCOUNT = "/account";
const ORGANIZATION = "/organization";
const DIALOG = '[role="dialog"]';
const SUBMIT = 'button[type="submit"]';
const DIALOG_SUBMIT = `${DIALOG} ${SUBMIT}`;
const DESTRUCTIVE = `${DIALOG} button[data-variant="destructive"]`;
const NAME = 'input[name="name"]';
const SOMEONE = "someone@example.com";
const EMAIL = 'input[name="email"]';
const CURRENT_PASSWORD = 'input[name="currentPassword"]';

describe("The focus when a signed-in form is saved", () => {
  const user = newUser("form-focus");
  let categoryPath = "";
  let metricPath = "";
  let logPath = "";

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);
    cy.request<Created>("POST", "/api/proxy/metric-categories", {
      name: "Health",
      color: CATEGORY_DEFAULTS.color,
      icon: CATEGORY_DEFAULTS.icon,
    }).then(({ body }) => {
      categoryPath = `/metric-categories/${body.data.id}`;
    });
    cy.request<Created>("POST", "/api/proxy/metrics", {
      name: "Pulse",
      defaultUnit: "bpm",
      isPublic: false,
    }).then(({ body }) => {
      const metricId = body.data.id;
      metricPath = `/metrics/${metricId}`;
      cy.request<Created>("POST", "/api/proxy/metric-logs", {
        metricId,
        type: "manual",
        logValue: 61,
        loggedAt: new Date().toISOString(),
      }).then(({ body: log }) => {
        logPath = `${metricPath}/logs/${log.data.id}`;
      });
    });
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(1280, 800);
    holdChanges();
  });

  const DIALOGS: readonly Dialog[] = [
    {
      label: "a new metric",
      path: () => "/metrics/new",
      fields: { name: "Sleep", defaultUnit: "h" },
      field: NAME,
    },
    { label: "a metric", path: () => `${metricPath}/edit`, field: NAME, hasDelete: true },
    {
      label: "a new category",
      path: () => "/metric-categories/new",
      fields: { name: "Sport" },
      field: NAME,
    },
    { label: "a category", path: () => `${categoryPath}/edit`, field: NAME, hasDelete: true },
    { label: "a log", path: () => logPath, field: 'input[name="logValue"]', hasDelete: true },
    { label: "a metric's settings", path: () => `${metricPath}/settings/edit` },
  ];

  for (const { label, path, fields = {}, field, hasDelete } of DIALOGS) {
    it(`stays where Enter was pressed when ${label} is refused`, () => {
      cy.visitInTheme(path(), THEME);
      for (const [name, value] of Object.entries(fields)) {
        cy.get(`${DIALOG} input[name="${name}"]`).type(value);
      }
      cy.get(DIALOG_SUBMIT).should("be.enabled");

      pressKeepsFocus({ on: DIALOG_SUBMIT });
      if (field) pressKeepsFocus({ on: `${DIALOG} ${field}`, button: DIALOG_SUBMIT });
      if (hasDelete) pressKeepsFocus({ on: DESTRUCTIVE });
    });
  }

  it("stays where Enter was pressed when an invitation is refused", () => {
    cy.visitInTheme(ORGANIZATION, THEME);
    cy.get(EMAIL).type(SOMEONE);

    pressKeepsFocus({ on: `form ${SUBMIT}` });
    pressKeepsFocus({ on: EMAIL, button: `form ${SUBMIT}` });
  });

  describe("on the user's organizations", () => {
    beforeEach(() => {
      // The page offers "Leave" only for the organization it was loaded for.
      cy.request<{ data: { organizations: object[] } }>("/api/proxy/organizations").then(
        ({ body }) => {
          const beta = { organizationId: "id-of-Beta", name: "Beta", isCurrent: false };
          const organizations = [...body.data.organizations, beta].map((organization) => ({
            ...organization,
            role: "member",
          }));
          cy.intercept("GET", /\/api\/proxy\/organizations(\?|$)/, {
            body: { status: "success", message: "OK", data: { organizations } },
          });
        },
      );
      cy.visitInTheme(ORGANIZATION, THEME);
    });

    it("stays on Switch when switching to another organization is refused", () => {
      pressKeepsFocus({ on: 'button:contains("Switch to Beta")' });
    });

    it("stays on Leave when leaving the open one is refused", () => {
      cy.contains("main button", "Leave").click();
      pressKeepsFocus({ on: DESTRUCTIVE, status: 429 });
    });
  });

  it("stays on the button when cancelling an invite is refused", () => {
    const invite = {
      inviteId: "id-of-invite",
      email: SOMEONE,
      role: "member",
      invitedBy: { userId: "id-of-user", username: user.username },
      createdAt: new Date().toISOString(),
      expiresAt: new Date().toISOString(),
    };
    cy.intercept("GET", "/api/proxy/organizations/*/invites*", {
      body: { status: "success", message: "OK", data: { invites: [invite], nextCursor: null } },
    });
    cy.visitInTheme(ORGANIZATION, THEME);
    cy.contains("button", "Cancel invite").click();

    pressKeepsFocus({ on: DESTRUCTIVE });
  });

  describe("on a member of the organization", () => {
    const answerMembers = (members: object[]) =>
      cy.intercept("GET", "/api/proxy/organizations/*/members*", {
        body: { status: "success", message: "OK", data: { members, nextCursor: null } },
      });
    const openPage = () => {
      const member = {
        membershipId: "id-of-membership",
        userId: "id-of-member",
        username: "someone",
        email: SOMEONE,
        role: "member",
        status: "active",
        joinedAt: new Date().toISOString(),
      };
      answerMembers([member]);
      cy.visitInTheme(ORGANIZATION, THEME);
    };

    const pressButton = (name: string) => cy.contains("main button", name).click();

    it("stays on the button when removing them is refused", () => {
      openPage();
      pressButton("Remove");

      pressKeepsFocus({ on: DESTRUCTIVE });
    });

    it("goes to a sentence when the dialog is closed and their row has gone meanwhile", () => {
      openPage();
      pressButton("Remove");
      // Removed all the same, though the answer says that something went wrong.
      answerMembers([]);
      cy.intercept("DELETE", "/api/proxy/memberships/*", { statusCode: 502, body: {} });
      cy.get(DESTRUCTIVE).click();
      cy.contains("main li", SOMEONE).should("not.exist");

      cy.get(DIALOG).contains("button", "Cancel").click();
      cy.focused().should("have.text", "The list has changed meanwhile.");
    });

    it("stays on the button when another role is refused, and goes to a password it asked for", () => {
      openPage();
      pressButton("Change role");
      cy.get(DIALOG).contains("label", "Admin").click();
      pressKeepsFocus({ on: DIALOG_SUBMIT });

      cy.get(DIALOG).contains("label", "Owner").click();
      const current = `${DIALOG} ${CURRENT_PASSWORD}`;
      cy.get(current).type(user.password);
      pressKeepsFocus({ on: DIALOG_SUBMIT, then: current });
      pressKeepsFocus({ on: current, button: DIALOG_SUBMIT });
    });
  });

  // These two ask for the current password, and a refusal goes to that field (#355).
  it("goes to the current password when a password change is refused", () => {
    const form = 'form[aria-label="Change password"]';
    const current = `${form} ${CURRENT_PASSWORD}`;
    cy.visitInTheme(ACCOUNT, THEME);
    cy.get(current).type(user.password);
    cy.get(`${form} input[name="password"]`).type("another-password");
    cy.get(`${form} input[name="passwordConfirmation"]`).type("another-password");

    pressKeepsFocus({ on: `${form} ${SUBMIT}`, then: current });
    pressKeepsFocus({ on: current, button: `${form} ${SUBMIT}` });
  });

  it("goes to the current password when ending the other sessions is refused", () => {
    cy.request("POST", "/api/proxy/auth/login", { email: user.email, password: user.password });
    cy.visitInTheme(ACCOUNT, THEME);
    cy.contains("button", "End all other sessions").click();
    const current = `${DIALOG} ${CURRENT_PASSWORD}`;
    cy.get(current).type(user.password);

    pressKeepsFocus({ on: DIALOG_SUBMIT, then: current });
    pressKeepsFocus({ on: current, button: DIALOG_SUBMIT });
  });

  it("stays on the button when a new link, or signing out, is refused", () => {
    cy.visitInTheme(ACCOUNT, THEME);
    // "Sending…" while it works.
    pressKeepsFocus({ on: 'main button:contains("Send")' });

    cy.get("main").contains("button", "Sign out").click();
    pressKeepsFocus({ on: DESTRUCTIVE, says: "Logout failed" });
  });

  const LISTS = [
    { label: "the profile", path: ACCOUNT, request: "auth/profile", shows: "Profile Visibility" },
    { label: "the sessions", path: ACCOUNT, request: "auth/sessions", shows: "Last used" },
    { label: "the organizations", path: ORGANIZATION, request: "organizations", shows: "Current" },
  ];

  for (const { label, path, request, shows } of LISTS) {
    it(`stays on "Try again" while ${label} fail, and goes to the page once they load`, () => {
      let respond: (req: CyHttpMessages.IncomingHttpRequest) => void | Promise<void> = (req) =>
        req.reply(REFUSED);
      cy.intercept("GET", new RegExp(`/api/proxy/${request}(\\?|$)`), (req) => respond(req));
      // "Refreshing…" while it works.
      const retry = 'main button:contains("Try again"), main button:contains("Refreshing")';
      cy.visitInTheme(path, THEME);

      cy.get(retry)
        .focus()
        .then(() => {
          respond = hold;
        });
      pressEnter();
      cy.get(retry).should("match", BUSY);
      cy.focused().should("match", retry);
      refuseHeld();
      cy.get(retry).should("not.match", BUSY);
      cy.focused()
        .should("match", retry)
        .then(() => {
          respond = (req) => req.continue();
        });

      pressEnter();
      cy.get("main").contains(shows).should("be.visible");
      cy.focused().should("have.attr", "id", "main");
    });
  }
});
