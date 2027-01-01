import { THEMES } from "../../support/a11y";
import { DIALOG } from "../../support/dialog";
import { REFUSAL } from "../../support/focus";
import {
  checkMessageFits,
  CLOSE_MESSAGE,
  message,
  pressAndHold,
  pressWhenReady,
  refuse,
} from "../../support/late-answer";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// A change on a page that is refused after the user has left was told to nobody, a card that could not
// be deleted said nothing in two of the four lists, and said it out of sight in the others (#423,
// ADR-0088). `leave-a-page-while-saving.int.test.tsx` has every such change; here are the ones that need
// the real router or a screen. Needs the local stack: `npm run test:e2e:stack`.
const API = "/api/proxy";
const DASHBOARD = "/dashboard";
const METRICS = "/metrics";
const CATEGORIES = "/metric-categories";
const ACCOUNT = "/account";
const ORGANIZATION = "/organization";
const PATH = "pathname";
const VISIBLE = "be.visible";
const GONE = "not.exist";
const DELETE = 'button[aria-label="Delete"]';
const NEW_PASSWORD = "e2e-stack-password-changed";
const PHONE = [390, 844] as const;
const NARROW = 320;

type Created = { data: { id: string } };

describe("A change on a page that is refused", () => {
  const user = newUser("refused-page");
  let metricId = "";

  const add = (path: string, body: object) =>
    cy.request<Created>("POST", `${API}${path}`, body).then((response) => response.body.data.id);
  const link = (href: string) => cy.get(`a[href="${href}"]`).filter(":visible").first();
  const follow = (href: string) => {
    link(href).click();
    cy.location(PATH).should("eq", href);
  };
  const button = (name: string) => cy.contains("main button", name);
  /** What React has not taken over yet can lose what is typed. */
  const waitForForm = (name: string) => pressWhenReady(() => cy.get(`input[name="${name}"]`));

  const changePassword = () => {
    cy.visit(ACCOUNT);
    // The form above it asks for the current password too, so its own first field says it is ready.
    waitForForm("password");
    cy.get('form[aria-label="Change password"] input[name="currentPassword"]').type(user.password);
    cy.get('input[name="password"]').type(NEW_PASSWORD);
    cy.get('input[name="passwordConfirmation"]').type(NEW_PASSWORD);
    pressAndHold(() => button("Change password"));
  };
  const invite = (email: string) => {
    waitForForm("email");
    cy.get('input[name="email"]').type(email);
    pressAndHold(() => button("Send invitation"));
  };
  const cardOf = (text: string) => cy.contains(".swipe-card:visible", text);
  const deleteCard = (text: string) => {
    pressWhenReady(() => cardOf(text).find('button[aria-label="More actions"]'));
    pressAndHold(() => cardOf(text).find(DELETE));
  };
  /** Not `be.visible` alone, which also holds for what has been scrolled away. */
  const expectOnScreen = (text: string) => {
    message(text)
      .should(VISIBLE)
      .should(($message) => {
        const { top, bottom } = $message[0].getBoundingClientRect();
        const { innerHeight } = $message[0].ownerDocument.defaultView ?? { innerHeight: 0 };
        expect(top, "the top").to.be.at.least(0);
        expect(bottom, "the bottom").to.be.at.most(innerHeight);
      });
  };

  before(() => {
    preflightStack();
    // Registering signs in once: one more session beside that of the tests.
    registerUser(user);
    signInSession(user);
    add(METRICS, { name: "Oldest", defaultUnit: "bpm", isPublic: false }).then((id) => {
      metricId = id;
      add("/metric-logs", {
        metricId: id,
        logValue: 61.5,
        type: "manual",
        loggedAt: new Date().toISOString(),
      });
    });
    for (const letter of "ABCDEFGHIJKL") {
      add(METRICS, { name: `Metric ${letter}`, defaultUnit: "kg", isPublic: false });
    }
    add(CATEGORIES, { name: "Health", color: "#E897A3", icon: "x" });
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(1280, 800);
  });

  it("is told on the page that a link led to", () => {
    changePassword();
    follow(DASHBOARD);
    refuse();

    message(`The password was not changed. ${REFUSAL}`).should(VISIBLE);
  });

  it("is told when it comes while the next page is still loading", () => {
    changePassword();
    const waiting: (() => void)[] = [];
    let isHolding = true;
    cy.intercept({ pathname: ORGANIZATION, query: { _rsc: "*" } }, () => {
      if (!isHolding) return undefined;
      return new Promise<void>((resolve) => waiting.push(resolve));
    });
    link(ORGANIZATION).click();
    cy.wrap(waiting).should("have.length.at.least", 1);
    cy.location(PATH).should("eq", ACCOUNT);
    refuse();

    const told = `The password was not changed. ${REFUSAL}`;
    message(told).should(VISIBLE);
    cy.then(() => {
      isHolding = false;
      waiting.forEach((goOn) => goOn());
    });
    cy.location(PATH).should("eq", ORGANIZATION);
    cy.contains("h1", "Organization").should(VISIBLE);
    message(told).should(VISIBLE);
  });

  it("is told where Back led from a dialog that has no address", () => {
    cy.visit(DASHBOARD);
    pressWhenReady(() => link(ORGANIZATION));
    cy.location(PATH).should("eq", ORGANIZATION);
    cy.viewport(...PHONE);
    follow(ACCOUNT);
    button("End all other sessions").click();
    cy.get(DIALOG).find('input[name="currentPassword"]').type(user.password);
    pressAndHold(() => cy.get(DIALOG).find('button[type="submit"]'));
    cy.go("back");
    cy.location(PATH).should("eq", ORGANIZATION);
    cy.get(DIALOG).should(GONE);
    refuse();

    message(`Your other sessions were not ended. ${REFUSAL}`).should(VISIBLE);
  });

  it("is told on the screen for a card far down the list, and again after another try", () => {
    cy.viewport(...PHONE);
    cy.visit(METRICS);
    deleteCard("Oldest");
    cy.window()
      .its("scrollY")
      .should("be.greaterThan", PHONE[1] / 2);
    refuse();

    const told = `The metric "Oldest" was not deleted. ${REFUSAL}`;
    expectOnScreen(told);
    cardOf("Oldest").should("exist");

    deleteCard("Oldest");
    message(told).should(GONE);
    refuse();
    expectOnScreen(told);
  });

  it("is told in the lists that said nothing", () => {
    cy.viewport(...PHONE);
    cy.visit(CATEGORIES);
    deleteCard("Health");
    refuse();
    expectOnScreen(`The category "Health" was not deleted. ${REFUSAL}`);

    cy.visit(`${METRICS}/${metricId}/logs`);
    deleteCard("61.5");
    refuse();
    expectOnScreen(`The log was not deleted. ${REFUSAL}`);
  });

  it("is gone once someone signs in after the session has ended by itself", () => {
    const told = "The invitation to sam@example.com was not sent.";
    cy.visit(ORGANIZATION);
    invite("sam@example.com");
    follow(DASHBOARD);
    refuse();
    message(told).should(VISIBLE);

    cy.clearCookies();
    link(METRICS).click();
    cy.location(PATH).should("eq", "/login");
    message(told).should(VISIBLE);

    // What sends the invitation holds every change back, and this one has to go through.
    cy.intercept("POST", `${API}/auth/login`, (req) => req.continue());
    cy.get('input[name="email"]').type(user.email);
    cy.get('input[name="password"]').type(user.password);
    cy.get('button[type="submit"]').click();
    cy.location(PATH).should("eq", METRICS);
    cy.contains("h1", "My Metrics").should(VISIBLE);
    message(told).should(GONE);
  });

  for (const theme of THEMES) {
    it(`has no accessibility violations and fits a narrow phone, in the ${theme} theme`, () => {
      const told = "The invitation to ribosomenbiosynthesegeschwindigkeitsmessung@example.com";
      cy.visitInTheme(ORGANIZATION, theme);
      invite("ribosomenbiosynthesegeschwindigkeitsmessung@example.com");
      follow(DASHBOARD);
      refuse();
      message(told).should(VISIBLE);
      cy.checkPageA11y(`the dashboard with a message (${theme})`);

      cy.viewport(NARROW, 640);
      checkMessageFits(NARROW);
      cy.get(CLOSE_MESSAGE).click();
      message(told).should(GONE);
    });
  }
});
