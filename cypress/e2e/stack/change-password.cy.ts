import { newUser, preflightStack, registerUser, signIn } from "../../support/stack";

// S-16 of the 2026-11-28 audit (#262): a signed-in user changes their password from the account
// page. The backend ends every other session and sends this one a new refresh cookie, which the
// proxy re-issues on this origin, so the page keeps working afterwards.
// Needs the local stack: `npm run test:e2e:stack`.
const NEW_PASSWORD = "e2e-stack-password-changed";

describe("Changing the password from the account page", () => {
  const user = newUser("chpw");

  before(() => {
    preflightStack();
    registerUser(user);
  });

  it("replaces the password and keeps this session", () => {
    signIn(user);
    cy.visitInTheme("/account", "light");

    cy.get('input[name="currentPassword"]').type(user.password);
    cy.get('input[name="password"]').type(NEW_PASSWORD);
    cy.get('input[name="passwordConfirmation"]').type(NEW_PASSWORD);
    cy.contains("button", "Change password").click();

    cy.contains('[role="status"]', "Password changed").should("be.visible");
    cy.checkPageA11y("account, password changed (light)");

    // This session goes on. Its access token outlives the change anyway, so this proves only that
    // nothing here signed the browser out; the new refresh cookie is the proxy's, tested in
    // the proxy's route test ("is re-issued from a password change").
    cy.visit("/dashboard");
    cy.location("pathname").should("eq", "/dashboard");

    const login = (password: string) =>
      cy.request({
        method: "POST",
        url: "/api/proxy/auth/login",
        body: { email: user.email, password },
        failOnStatusCode: false,
      });
    login(NEW_PASSWORD).its("status").should("eq", 200);
    login(user.password).its("status").should("eq", 401);
  });
});
