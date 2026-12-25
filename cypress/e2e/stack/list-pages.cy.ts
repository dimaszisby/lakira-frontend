import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// Every page of a list shows its own rows, however it is reached (#358, ADR-0076). The rules for
// each list are in `src/app/(app)/__tests__/list-pages.int.test.tsx`; this is the real backend's
// cursors, the router's own timing and a slow connection. Needs the local stack:
// `npm run test:e2e:stack`.
const STAMP = Date.now();
const METRICS = "/api/proxy/metrics";
// In the order of `sort=name`, one on each page.
const NAMES = ["Alpha", "Bravo", "Charlie", "Delta"].map((name) => `${name} ${STAMP}`);
const LIST = "/metrics?mode=pages&limit=1&sort=name";
const NEXT = 'button[aria-label="Next page"]';

const pageButton = (page: number) => cy.get(`button[aria-label="Go to page ${page}"]`);

/** The page that is marked as open, with that page's row and no other. */
const expectPage = (page: number, count = NAMES.length) => {
  pageButton(page).should("have.attr", "aria-current", "page");
  cy.get("main").should((main) => {
    const shown = NAMES.filter((name) => main.text().includes(name));
    expect(shown).to.deep.equal([NAMES[page - 1]]);
  });
  cy.get('button[aria-label^="Go to page"]').should("have.length", count);
};

describe("The pages of a list", () => {
  const user = newUser("list-pages");

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);
    NAMES.forEach((name) => {
      cy.request("POST", METRICS, { name, defaultUnit: "kg", isPublic: false });
    });
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(1280, 800);
  });

  it("shows each page's own rows when Next is pressed faster than they load", () => {
    cy.visit(LIST);
    expectPage(1);
    cy.intercept("GET", `${METRICS}?*`, (req) => {
      req.continue((res) => {
        res.setDelay(500);
      });
    }).as("page");

    cy.get(NEXT).click();
    cy.get(NEXT).click();
    expectPage(3);
    cy.location("search").should("include", "page=3");

    cy.get(NEXT).click();
    expectPage(4);
    cy.get(NEXT).should("be.disabled");
    // Pages 2, 3 and 4, and none of them twice.
    cy.get("@page.all").should("have.length", 3);
  });

  it("opens the page whose number is pressed, and stays there after a reload", () => {
    cy.visit(LIST);
    expectPage(1);

    pageButton(4).click();
    expectPage(4);
    cy.location("search").should("include", "page=4");
    cy.reload();
    expectPage(4);

    pageButton(1).click();
    expectPage(1);
    cy.location("search").should("not.include", "page=");
  });

  it("goes to the last page there is when the open page's only row is deleted", () => {
    // Below `sm`, where the list is cards: the desktop table has no delete control.
    cy.viewport(390, 844);
    cy.visit(`${LIST}&page=4`);
    expectPage(4);

    cy.contains("li", NAMES[3]).within(() => {
      cy.get('button[aria-label="More actions"]').click();
      cy.get('button[aria-label="Delete"]').click();
    });

    expectPage(3, 3);
    cy.contains("No metrics yet").should("not.exist");
  });
});
