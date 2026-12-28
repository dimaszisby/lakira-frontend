import { REFRESH_COOKIE_NAME, SESSION_COOKIE_NAME } from "../../../src/constants/app";
import { DIALOG } from "../../support/dialog";
import { pressWhenReady } from "../../support/late-answer";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// After a session had ended by itself, signing in left the user on the form (#427), and Back led to the
// form after any sign-in (#410). ADR-0089. The router keeps what a link was answered with, and only a
// browser has that router and a history. Needs the local stack: `npm run test:e2e:stack`.
const HOME = "/";
const LOGIN = "/login";
const REGISTER = "/register";
const DASHBOARD = "/dashboard";
const METRICS = "/metrics";
const ORGANIZATION = "/organization";
const ANOTHER_PAGE = "/forgot-password";
const PATH = "pathname";
const VISIBLE = "be.visible";
const SUBMIT = 'form button[type="submit"]';
const EMAIL = 'input[name="email"]';
const MY_METRICS = "My Metrics";

describe("Signing in", () => {
  const user = newUser("leads-on");

  const link = (href: string) => cy.get(`a[href="${href}"]`).filter(":visible").first();
  const expectPage = (address: string, heading: string) => {
    cy.location(PATH).should("eq", address);
    cy.contains("h1", heading).should(VISIBLE);
  };
  const fillLogin = () => {
    pressWhenReady(() => cy.get(EMAIL));
    cy.get(EMAIL).type(user.email);
    cy.get('input[name="password"]').type(user.password, { log: false });
  };
  const fillRegister = () => {
    const { email, username, password } = newUser("leads-on-new");
    pressWhenReady(() => cy.get(EMAIL));
    cy.get('input[name="username"]').type(username);
    cy.get(EMAIL).type(email);
    cy.get('input[name="password"]').type(password, { log: false });
    cy.get('input[name="passwordConfirmation"]').type(password, { log: false });
  };
  const FORMS = [
    ["signing in", LOGIN, "Login", fillLogin],
    ["registering", REGISTER, "Register", fillRegister],
  ] as const;

  before(() => {
    preflightStack();
    registerUser(user);
    // Registering signs in, and that would last into the first test.
    cy.clearCookies();
  });

  beforeEach(() => {
    cy.viewport(1280, 800);
  });

  describe("after a session that ended by itself", () => {
    const setUnusable = (name: string, path: string) =>
      cy.setCookie(name, "not-a-token", { path, secure: true, httpOnly: true, hostOnly: true });
    const ENDINGS = [
      ["its cookies are gone", () => cy.clearCookies()],
      [
        "its renewal is refused",
        () => {
          setUnusable(SESSION_COOKIE_NAME, "/");
          setUnusable(REFRESH_COOKIE_NAME, "/api");
        },
      ],
    ] as const;

    const openWhileSignedIn = (address: string, heading: string) => {
      signInSession(user);
      cy.visit(address);
      cy.contains("h1", heading).should(VISIBLE);
    };

    for (const [how, end] of ENDINGS) {
      for (const [address, heading] of [
        [METRICS, MY_METRICS],
        [ORGANIZATION, "Organization"],
      ]) {
        it(`leads to ${address}, whose link led to the form, when ${how}`, () => {
          openWhileSignedIn(DASHBOARD, "Dashboard");
          end();
          pressWhenReady(() => link(address));
          cy.location(PATH).should("eq", LOGIN);

          fillLogin();
          cy.get(SUBMIT).click();
          expectPage(address, heading);
        });
      }
    }

    // A guard: this worked before #427 was fixed.
    for (const [doing, form, label, fill] of FORMS) {
      it(`leads to the dashboard after ${doing} through "${label}" at the top`, () => {
        openWhileSignedIn(METRICS, MY_METRICS);
        cy.clearCookies();
        pressWhenReady(() => link(DASHBOARD));
        cy.location(PATH).should("eq", LOGIN);
        link(form).click();
        cy.location().should(({ pathname, search }) => {
          expect(pathname + search).to.eq(form);
        });

        fill();
        cy.get(SUBMIT).click();
        expectPage(DASHBOARD, "Dashboard");
      });
    }
  });

  describe("takes the form out of the history", () => {
    for (const [doing, form, , fill] of FORMS) {
      it(`so that Back after ${doing} leads to the page before it`, () => {
        cy.visit(HOME);
        pressWhenReady(() => link(form));
        cy.location(PATH).should("eq", form);
        fill();
        cy.get(SUBMIT).click();
        expectPage(DASHBOARD, "Dashboard");

        cy.go("back");
        cy.location(PATH).should("eq", HOME);
        cy.contains("Track and monitor your progress").should(VISIBLE);
      });
    }

    it("so that Back does not open a dialog again that was closed after signing in", () => {
      cy.visit(ANOTHER_PAGE);
      cy.visit(`${METRICS}/new`);
      cy.location(PATH).should("eq", LOGIN);
      fillLogin();
      cy.get(SUBMIT).click();
      cy.location(PATH).should("eq", `${METRICS}/new`);
      pressWhenReady(() => cy.get(`${DIALOG} button[aria-label="Close modal"]`));
      expectPage(METRICS, MY_METRICS);

      cy.go("back");
      cy.location(PATH).should("eq", ANOTHER_PAGE);
      cy.get(DIALOG).should("not.exist");
    });
  });

  for (const [doing, form, , fill] of FORMS) {
    it(`sends the form once, however often it is pressed while the page after ${doing} loads`, () => {
      cy.visit(form);
      fill();
      cy.intercept("POST", `/api/proxy/auth${form}`).as("sent");
      cy.intercept({ method: "GET", pathname: DASHBOARD }, (req) => {
        req.on("response", (res) => {
          res.setDelay(1000);
        });
      }).as("nextPage");

      // Pressed by the page itself: Cypress waits with its commands until the next page is there.
      cy.get(SUBMIT).then(([button]) => {
        cy.window().then((win) => {
          win.setInterval(() => button.click(), 50);
        });
      });
      expectPage(DASHBOARD, "Dashboard");
      // Without the delay, the page could be there before a second press.
      cy.wait("@nextPage");
      cy.get("@sent.all").should("have.length", 1);
    });
  }
});
