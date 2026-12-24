import { REFRESH_COOKIE_NAME } from "../../../src/constants/app";
import { newUser, preflightStack, registerUser, signIn } from "../../support/stack";

// #334: a user sees where they are signed in, and ends the other sessions with their password. The
// backend marks the caller's own by the refresh cookie, which reaches it only because the proxy
// sends it (ADR-0073), and names each by the User-Agent of its last refresh (ADR-0075).
// Needs the local stack: `npm run test:e2e:stack`.
const VISIBLE = "be.visible";
const IPHONE = "Safari on iPhone";
const IPHONE_USER_AGENT =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
/** Cypress's own browser, on a developer's machine and in CI. */
const THIS_BROWSER = /^Chrome on (Mac|Linux|Windows)/;
const HAVE_LENGTH = "have.length";
const PHONE_WIDTH = 320;
const DIALOG = '[role="dialog"]';
const PASSWORD_FIELD = 'input[name="currentPassword"]';
const REVIVE = "/api/auth/revive?returnUrl=%2Faccount";

const sessionsCard = () => cy.contains("h2", "Where you're signed in").closest(".card");
const rows = () => sessionsCard().find("li");
const ownRow = () => rows().first();

describe("The sessions on the account page", () => {
  const user = newUser("sess");

  /** The refresh cookie a response set, as the device that got it would send it back. */
  const refreshCookieOf = ({ headers }: Cypress.Response<unknown>): string => {
    const cookies = [headers["set-cookie"]].flat();
    const cookie = cookies.find((entry) => entry?.startsWith(`${REFRESH_COOKIE_NAME}=`));
    return String(cookie).split(";")[0];
  };

  const signInOnIphone = () =>
    cy.request({
      method: "POST",
      url: "/api/proxy/auth/login",
      headers: { "User-Agent": IPHONE_USER_AGENT },
      body: { email: user.email, password: user.password },
    });

  /** Renews the iPhone's session as its own browser would, with no cookie but its own. */
  const renewIphone = (cookie: string) => {
    cy.clearCookies();
    return cy.request({
      url: REVIVE,
      headers: { "User-Agent": IPHONE_USER_AGENT, Cookie: cookie },
      followRedirect: false,
    });
  };

  before(() => {
    preflightStack();
    // Registering signs in once, from this browser: one more session beside those below.
    registerUser(user);
  });

  it("ends a lost phone's session, which can then not be renewed", () => {
    // Renewed once before it is ended, so the refusal at the end is the ending's doing.
    signInOnIphone()
      .then((response) => renewIphone(refreshCookieOf(response)))
      .then((response) => {
        expect(response.headers.location).to.eq("/account");
        cy.wrap(refreshCookieOf(response)).as("iphoneCookie");
      });
    cy.clearCookies();
    signIn(user);
    cy.visitInTheme("/account", "light");

    ownRow().should("contain", "This device").and("contain", "Sign out");
    ownRow().find("p").first().invoke("text").should("match", THIS_BROWSER);
    rows().should(HAVE_LENGTH, 3);
    cy.checkPageA11y("account with sessions (light)");

    cy.contains("li", IPHONE).contains("button", "End session").click();
    cy.get(DIALOG).should(VISIBLE).and("contain", "for up to 15 minutes");
    cy.focused().should("have.attr", "name", "currentPassword");
    cy.get(PASSWORD_FIELD).last().type("not-the-password{enter}");
    cy.get(DIALOG).contains("Current password is incorrect").should(VISIBLE);
    cy.checkPageA11y("ending a session, wrong password (light)");

    cy.get(DIALOG).find(PASSWORD_FIELD).clear();
    cy.get(DIALOG).find(PASSWORD_FIELD).type(`${user.password}{enter}`);
    cy.get(DIALOG).should("not.exist");
    cy.focused().should("contain", `${IPHONE} was signed out.`);
    rows().should(HAVE_LENGTH, 2).and("not.contain", IPHONE);

    // The backend refuses the phone's next renewal, so the phone has to sign in again.
    cy.get<string>("@iphoneCookie")
      .then(renewIphone)
      .its("headers.location")
      .should("match", /^\/login/);
  });

  it("ends every other session, and still names this browser once renewed", () => {
    cy.viewport(PHONE_WIDTH, 844);
    signInOnIphone();
    cy.clearCookies();
    signIn(user);
    cy.visitInTheme("/account", "dark");

    rows().should("have.length.greaterThan", 2);
    sessionsCard().contains("button", "End all other sessions").click();
    // The same gap on both sides: a dialog as wide as the screen starts at the gap and runs off it.
    cy.get(DIALOG).should(($dialog) => {
      const { left, right } = $dialog[0].getBoundingClientRect();
      const { clientWidth } = $dialog[0].ownerDocument.documentElement;
      expect(left, "the gap on the left").to.be.greaterThan(0);
      expect(clientWidth - right, "the gap on the right").to.be.closeTo(left, 1);
    });
    cy.checkPageA11y("ending all other sessions (dark)");
    cy.get(DIALOG).find(PASSWORD_FIELD).type(user.password);
    cy.get(DIALOG).contains("button", "End all other sessions").click();
    cy.focused().should("contain", "You were signed out everywhere else.");
    sessionsCard().contains("You're not signed in anywhere else.").should(VISIBLE);
    rows().should(HAVE_LENGTH, 1);

    // A refresh is this server's call, not the browser's. Before ADR-0075 the list then said "node".
    cy.request({ url: REVIVE, followRedirect: false })
      .its("headers.location")
      .should("eq", "/account");
    cy.reload();
    rows().should(HAVE_LENGTH, 1);
    ownRow().should("contain", "This device");
    ownRow().find("p").first().invoke("text").should("match", THIS_BROWSER);
  });
});
