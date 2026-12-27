import { THEMES } from "../../support/a11y";
import { DIALOG } from "../../support/dialog";
import { pressEnter, REFUSAL, REFUSED } from "../../support/focus";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// A change that is refused after the user has left its dialog was told to nobody (#420), and an open
// dialog kept every message from a screen reader (#407, ADR-0087). Only a browser applies `inert`, and
// has a page to go back to. Needs the local stack: `npm run test:e2e:stack`.
const API = "/api/proxy";
const DASHBOARD = "/dashboard";
const METRICS = "/metrics";
const CATEGORIES = "/metric-categories";
const PATH = "pathname";
const VISIBLE = "be.visible";
const GONE = "not.exist";
const SWITCHED_OFF = "[inert]";
const NAME = 'input[name="name"]';
const SUBMIT = `${DIALOG} button[type="submit"]`;
const CLOSE_DIALOG = `${DIALOG} button[aria-label="Close modal"]`;
const CLOSE_MESSAGE = 'button[aria-label="Close message"]';
const CREATE_CATEGORY = "Create Category";
const SIGN_OUT = "Sign out";
const NARROW = 320;

type Created = { data: { id: string } };

describe("A change that is refused after its dialog was left", () => {
  const user = newUser("refused-later");
  let answer: (how: "refuse" | "lose") => void = () => {};

  const addMetric = (name: string) =>
    cy
      .request<Created>("POST", `${API}${METRICS}`, { name, defaultUnit: "bpm", isPublic: false })
      .then(({ body }) => `${METRICS}/${body.data.id}`);

  /** Presses what sends a change, which waits for `answer`. The backend never gets it. */
  const pressAndHold = (control: () => Cypress.Chainable) => {
    let sent = 0;
    let isLost = false;
    cy.intercept({ method: /^(POST|PUT|PATCH|DELETE)$/, url: /\/api\/(proxy|auth)\// }, (req) => {
      sent += 1;
      // The browser, not the app, sends a request again when its open connection is cut.
      if (isLost) return req.destroy();
      return new Promise<void>((resolve) => {
        answer = (how) => {
          if (how === "refuse") req.reply(REFUSED);
          else {
            isLost = true;
            req.destroy();
          }
          resolve();
        };
      });
    });
    control().click();
    cy.wrap(null).should(() => expect(sent, "changes sent").to.equal(1));
  };
  const refuse = () => cy.then(() => answer("refuse"));

  /** After a visit a button is on the screen before it works. React marks it when it does. */
  const pressWhenReady = (find: () => Cypress.Chainable<JQuery<HTMLElement>>) => {
    find().should(($control) => {
      const marks = Object.keys($control[0]).filter((key) => key.startsWith("__reactProps"));
      expect(marks, "React has taken the page over").to.have.length(1);
    });
    find().click();
  };
  const editMetric = () => {
    pressWhenReady(() => cy.get('button[aria-label="Edit Metric"]'));
    cy.get(DIALOG).should(VISIBLE);
  };

  const message = (text: string) => cy.contains('[role="alert"]', text);
  const follow = (href: string) => {
    cy.get(`a[href="${href}"]`).filter(":visible").first().click();
    cy.location(PATH).should("eq", href);
  };
  const expectLeft = (path: string) => {
    cy.get(DIALOG).should(GONE);
    cy.location(PATH).should("eq", path);
  };
  /**
   * A wide list draws its whole page once more as soon as it works, and a press at that moment is lost.
   * It has loaded after that. No category is ever saved here, so it stays empty.
   */
  const waitForList = () => cy.contains("No categories yet").should(VISIBLE);
  const openNewCategory = () => {
    cy.contains("main button", CREATE_CATEGORY).click();
    cy.get(DIALOG).should(VISIBLE);
  };
  /** Saves a new category, and is back on the list before the answer. */
  const leaveNewCategory = (name: string) => {
    openNewCategory();
    cy.get(NAME).type(name);
    pressAndHold(() => cy.get(SUBMIT));
    cy.go("back");
    expectLeft(CATEGORIES);
  };

  before(() => {
    preflightStack();
    registerUser(user);
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(1280, 800);
  });

  it("is told where Back led, until the message is closed, also on the next page", () => {
    cy.visit(CATEGORIES);
    waitForList();
    leaveNewCategory("Sport");
    refuse();

    const told = `The category "Sport" was not saved. ${REFUSAL}`;
    message(told).should(VISIBLE);
    cy.contains("tr", "Sport").should(GONE);
    // Longer than the four seconds after which an error used to go.
    // eslint-disable-next-line cypress/no-unnecessary-waiting
    cy.wait(4500);
    follow(METRICS);
    message(told).should(VISIBLE);

    cy.contains("main button", "Create Metric").focus();
    cy.get(CLOSE_MESSAGE).focus();
    pressEnter();
    message(told).should(GONE);
    cy.focused().should("contain.text", "Create Metric");
  });

  it("is told where closing the dialog led", () => {
    addMetric("Pulse").then((page) => {
      cy.visit(page);
      editMetric();
      cy.get(NAME).clear().type("Heart");
      pressAndHold(() => cy.get(SUBMIT));
      cy.get(CLOSE_DIALOG).click();
      expectLeft(page);
      refuse();

      message(`The metric "Heart" was not saved. ${REFUSAL}`).should(VISIBLE);
      cy.contains("h1", "Pulse").should(VISIBLE);
    });
  });

  it("is told after a deletion, over the page of what is still there", () => {
    addMetric("Still here").then((page) => {
      cy.visit(page);
      editMetric();
      pressAndHold(() => cy.get(DIALOG).contains("button", "Delete Metric"));
      cy.go("back");
      expectLeft(page);
      refuse();

      message(`The metric "Still here" was not deleted. ${REFUSAL}`).should(VISIBLE);
      cy.location(PATH).should("eq", page);
    });
  });

  it("is not claimed when the connection was lost, since the change may have been made", () => {
    cy.visit(CATEGORIES);
    waitForList();
    leaveNewCategory("Travel");
    cy.then(() => answer("lose"));

    message('The category "Travel" may not have been saved.').should(VISIBLE);
  });

  it("can be read out and closed over a dialog that was opened again, which stays", () => {
    cy.visit(CATEGORIES);
    waitForList();
    leaveNewCategory("First");
    openNewCategory();
    cy.get(NAME).type("Second");
    refuse();

    message('The category "First" was not saved.').closest(SWITCHED_OFF).should(GONE);
    // The page is, so the message is an exception and not a dialog that switches nothing off.
    cy.get("main").closest(SWITCHED_OFF).should("exist");

    cy.get(CLOSE_MESSAGE).click();
    message("First").should(GONE);
    cy.get(NAME).should("have.value", "Second").and("have.focus");
  });

  it("can be read out when it is signing out that was refused", () => {
    cy.visit(DASHBOARD);
    pressWhenReady(() => cy.contains("aside button", SIGN_OUT));
    pressAndHold(() => cy.get(DIALOG).contains("button", SIGN_OUT));
    refuse();

    message("Logout failed").closest(SWITCHED_OFF).should(GONE);
    cy.get("main").closest(SWITCHED_OFF).should("exist");
  });

  for (const theme of THEMES) {
    it(`has no accessibility violations and fits a narrow phone, in the ${theme} theme`, () => {
      const word = "Ribosomenbiosynthesegeschwindigkeitsmessung";
      cy.visitInTheme(CATEGORIES, theme);
      waitForList();
      leaveNewCategory(word);
      refuse();
      message(word).should(VISIBLE);
      cy.checkPageA11y(`a list with a message (${theme})`);

      cy.viewport(NARROW, 640);
      cy.get(CLOSE_MESSAGE)
        .parent()
        .should(($card) => {
          const { left, right } = $card[0].getBoundingClientRect();
          expect(left, "the left side").to.be.at.least(0);
          expect(right, "the right side").to.be.at.most(NARROW);
        });
      cy.get(CLOSE_MESSAGE).click();
      message(word).should(GONE);
    });
  }
});
