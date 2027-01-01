import { THEMES } from "../../support/a11y";
import type { StackUser } from "../../support/stack";
import { newUser, preflightStack, registerUser, signIn, tokenFor } from "../../support/stack";

// #418: a user changes their email address on the account page. The backend sends a link to the new
// one, and the account keeps the old one until that link is opened. Only the real backend and its
// real emails show the whole way.
// Needs the local stack: `npm run test:e2e:stack`.
const THEME = "light";
const ACCOUNT = "/account";
const VISIBLE = "be.visible";
const FORM = 'form[aria-label="Change email address"]';
const STATUS = '[role="status"]';
const CHANGED = "Email address changed";
const DEAD = "This link no longer works";

const field = (name: string) => `${FORM} input[name="${name}"]`;

const askToChange = (email: string, password: string) => {
  cy.get(field("email")).clear().type(email);
  cy.get(field("currentPassword")).clear().type(password, { log: false });
  cy.get(`${FORM} button[type="submit"]`).click();
};

/** The message belongs to the field, and the field has the focus. */
const expectErrorOn = (name: string, message: string) => {
  cy.get(FORM).contains(message).should(VISIBLE);
  cy.focused().should("have.attr", "name", name).and("have.attr", "aria-invalid", "true");
};

const openLink = (token: string, theme: "light" | "dark" = THEME) =>
  cy.visitInTheme(`/confirm-email-change?token=${encodeURIComponent(token)}`, theme);

const statusOfSignIn = (email: string, password: string) =>
  cy
    .request({
      method: "POST",
      url: "/api/proxy/auth/login",
      body: { email, password },
      failOnStatusCode: false,
    })
    .its("status");

describe("Changing the email address", () => {
  const taken = newUser("email-taken");

  /** Someone new for each test, signed in: a test that failed halfway leaves nothing behind. */
  const someone = (role: string): StackUser => {
    const user = newUser(role);
    registerUser(user);
    signIn(user);
    return user;
  };

  before(() => {
    preflightStack();
    registerUser(taken);
  });
  beforeEach(() => {
    cy.clearCookies();
  });

  it("says what is wrong, on its field", () => {
    const user = someone("email-refused");
    cy.visitInTheme(ACCOUNT, "dark");

    askToChange(newUser("email-next").email, "not-the-current-password");
    expectErrorOn("currentPassword", "Current password is incorrect");

    askToChange(user.email, user.password);
    expectErrorOn("email", "The new email must differ from the current one");

    askToChange(taken.email, user.password);
    expectErrorOn("email", "Email already in use");
    cy.checkPageA11y("account, email address refused (dark)");
  });

  it("changes it from a browser that is signed out, and only when the link is opened", () => {
    const user = someone("email-out");
    const next = newUser("email-out-next").email;
    cy.visitInTheme(ACCOUNT, THEME);
    askToChange(next, user.password);

    cy.contains(STATUS, `We sent a link to ${next}`).should(VISIBLE);
    cy.focused().should("contain.text", `your address stays ${user.email}`);
    cy.get(field("currentPassword")).should("have.value", "");
    cy.checkPageA11y("account, link to the new address sent (light)");

    statusOfSignIn(user.email, user.password).should("equal", 200);
    statusOfSignIn(next, user.password).should("equal", 401);

    tokenFor(next, "change").then((token) => {
      cy.clearCookies();
      openLink(token);
      cy.contains("h1", CHANGED).should(VISIBLE);
      cy.checkPageA11y("confirm new email, changed (light)");

      // The same link again, as from a browser that restores its tabs.
      for (const theme of THEMES) {
        openLink(token, theme);
        cy.contains("h1", DEAD).should(VISIBLE);
        cy.checkPageA11y(`confirm new email, used link (${theme})`);
      }
    });
    cy.contains("a", "Go to login").click();
    cy.location("pathname").should("eq", "/login");

    statusOfSignIn(next, user.password).should("equal", 200);
    statusOfSignIn(user.email, user.password).should("equal", 401);
  });

  it("shows the new address in the profile of someone who is signed in", () => {
    const user = someone("email-in");
    const first = newUser("email-in-first").email;
    const second = newUser("email-in-second").email;
    cy.visitInTheme(ACCOUNT, THEME);
    askToChange(first, user.password);
    cy.contains(STATUS, first).should(VISIBLE);
    tokenFor(first, "change").as("replaced");

    // A new request replaces the one that waits.
    askToChange(second, user.password);
    cy.contains(STATUS, second).should(VISIBLE);
    cy.get<string>("@replaced").then((token) => openLink(token));
    cy.contains("h1", DEAD).should(VISIBLE);

    tokenFor(second, "change").then((token) => openLink(token));
    cy.contains("h1", CHANGED).should(VISIBLE);
    cy.contains("a", "Go to your account").click();
    cy.location("pathname").should("eq", ACCOUNT);
    cy.contains("dd", second).should(VISIBLE);
    // The link proved that the address is theirs.
    cy.contains("Confirm your email address").should("not.exist");
  });

  it("says that the address was taken before the link was opened", () => {
    const user = someone("email-late");
    const other = newUser("email-late-next");
    cy.visitInTheme(ACCOUNT, THEME);
    askToChange(other.email, user.password);
    cy.contains(STATUS, other.email).should(VISIBLE);

    tokenFor(other.email, "change").then((token) => {
      registerUser(other);
      cy.clearCookies();
      openLink(token, "dark");
    });
    cy.contains("h1", "This address is taken").should(VISIBLE);
    cy.checkPageA11y("confirm new email, address taken (dark)");
    statusOfSignIn(user.email, user.password).should("equal", 200);
  });
});
