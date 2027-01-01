import { newUser, preflightStack, registerUser, signIn } from "../../support/stack";

// S-16 of the 2026-11-28 audit (#262): a signed-in user changes their password from the account
// page. The backend ends every other session and sends this one a new refresh cookie, which the
// proxy re-issues on this origin, so the page keeps working afterwards.
// Needs the local stack: `npm run test:e2e:stack`.
const NEW_PASSWORD = "e2e-stack-password-changed";

// The form above it asks for the current password too (#418).
const field = (name: string) => `form[aria-label="Change password"] input[name="${name}"]`;

const changePassword = (current: string, next: string) => {
  cy.get(field("currentPassword")).clear().type(current);
  cy.get(field("password")).clear().type(next);
  cy.get(field("passwordConfirmation")).clear().type(next);
  cy.contains("button", "Change password").click();
};

/** The message belongs to the field, and the field has the focus. */
const expectErrorOn = (name: string, message: string) => {
  cy.focused().should("have.attr", "name", name).and("have.attr", "aria-invalid", "true");
  cy.get(field(name))
    .invoke("attr", "aria-errormessage")
    .then((id) => {
      cy.get(`[id="${id}"]`).should("have.text", message);
    });
  cy.contains("Validation failed").should("not.exist");
};

describe("Changing the password from the account page", () => {
  const user = newUser("chpw");

  before(() => {
    preflightStack();
    registerUser(user);
  });

  // #355: the backend's own answers, since the form reads which field each one names.
  it("says which password is wrong, on its field", () => {
    signIn(user);
    cy.visitInTheme("/account", "dark");

    changePassword("not-the-current-password", NEW_PASSWORD);
    expectErrorOn("currentPassword", "Current password is incorrect");
    cy.checkPageA11y("account, wrong current password (dark)");

    changePassword(user.password, user.password);
    expectErrorOn("password", "The new password must differ from the current one");
    cy.get(field("currentPassword")).should("not.have.attr", "aria-invalid", "true");
  });

  it("replaces the password and keeps this session", () => {
    signIn(user);
    cy.visitInTheme("/account", "light");

    changePassword(user.password, NEW_PASSWORD);

    cy.contains('[role="status"]', "Password changed").should("be.visible");
    // The button that had the focus was disabled while the request ran (#380).
    cy.focused().should("contain.text", "Password changed");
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
