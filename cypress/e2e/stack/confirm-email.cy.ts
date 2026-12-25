import { THEMES } from "../../support/a11y";
import { newUser, preflightStack, tokenFor } from "../../support/stack";

// A new user's first minutes (#331): signing up through the form, being told that an email is
// waiting and what stays locked until it is opened, and coming back from that email still signed in.
// Before #331 only the Account page mentioned the email, and the confirmation page told everyone to
// log in. Needs the local stack: `npm run test:e2e:stack`.
//
// The tests are one journey and run in order; the session is kept between them.
const THEME = "light";
const VISIBLE = "be.visible";
const DASHBOARD = "/dashboard";
const TITLE = "Confirm your email address";
const DISMISS = 'button[aria-label="Dismiss notice"]';
const EMPTY_DASHBOARD = "No metrics yet";
const REFUSAL = "Too many verification email requests, please try again later.";

describe("Confirming the email of a new account", { testIsolation: false }, () => {
  const user = newUser("confirm");

  before(() => {
    preflightStack();
    cy.clearCookies();
  });

  it("tells a new user, right after signing up, that an email is waiting", () => {
    cy.visitInTheme("/register", THEME);
    cy.get('input[name="username"]').type(user.username);
    cy.get('input[name="email"]').type(user.email);
    cy.get('input[name="password"]').type(user.password, { log: false });
    cy.get('input[name="passwordConfirmation"]').type(user.password, { log: false });
    cy.contains("button", "Sign Up").click();

    cy.location("pathname").should("eq", DASHBOARD);
    cy.contains(TITLE).should(VISIBLE);
    cy.contains(`We sent a link to ${user.email}`).should(VISIBLE);
    cy.contains("you can't invite people to your organization").should(VISIBLE);
  });

  it("can be closed, stays closed on other pages, and returns when the app is loaded again", () => {
    cy.get(DISMISS).click();
    cy.contains(TITLE).should("not.exist");
    cy.focused().should("have.attr", "id", "main");

    cy.get('a[href="/metrics"]').filter(":visible").first().click();
    cy.location("pathname").should("eq", "/metrics");
    cy.get('a[href="/dashboard"]').filter(":visible").first().click();
    cy.location("pathname").should("eq", DASHBOARD);
    cy.contains(EMPTY_DASHBOARD).should(VISIBLE);
    cy.contains(TITLE).should("not.exist");

    cy.reload();
    cy.contains(TITLE).should(VISIBLE);
  });

  // Asked for from the browser, it appeared above what was already on screen and pushed it down
  // (#372). Here the browser's own request is refused, so the notice can only be the server's.
  it("comes with the page, not after it", () => {
    cy.intercept("GET", "/api/proxy/auth/profile", {
      statusCode: 403,
      body: { status: "fail", message: "Forbidden" },
    });
    cy.visitInTheme(DASHBOARD, THEME);
    cy.contains(EMPTY_DASHBOARD).should(VISIBLE);
    cy.contains(TITLE).should(VISIBLE);
  });

  for (const theme of THEMES) {
    it(`has no violations with the notice on screen in the ${theme} theme`, () => {
      cy.visitInTheme(DASHBOARD, theme);
      cy.contains(TITLE).should(VISIBLE);
      cy.contains(EMPTY_DASHBOARD).should(VISIBLE);
      cy.checkPageA11y(`dashboard, email not confirmed (${theme})`);

      // The backend refuses after a few links in an hour, and the notice says why.
      cy.intercept("POST", "/api/proxy/auth/resend-verification", {
        statusCode: 429,
        body: { status: "error", message: REFUSAL },
      });
      cy.contains("button", "Send a new link").click();
      cy.contains('[role="alert"]', REFUSAL).should(VISIBLE);
      cy.checkPageA11y(`dashboard, a new link refused (${theme})`);

      cy.visitInTheme("/account", theme);
      cy.contains(TITLE).should(VISIBLE);
      cy.get(DISMISS).should("not.exist");
      cy.checkPageA11y(`account, email not confirmed (${theme})`);
    });
  }

  it("brings a signed-in user back to the dashboard, without the notice", () => {
    tokenFor(user.email, "verify").then((token) => {
      cy.visitInTheme(`/verify-email?token=${encodeURIComponent(token)}`, THEME);
    });
    cy.contains("Your address is confirmed.").should(VISIBLE);
    cy.contains("a", "Go to login").should("not.exist");
    cy.checkPageA11y("verify email, success, signed in (light)");

    cy.contains("a", "Go to dashboard").click();
    cy.location("pathname").should("eq", DASHBOARD);
    cy.contains(EMPTY_DASHBOARD).should(VISIBLE);
    cy.contains(TITLE).should("not.exist");
  });
});
