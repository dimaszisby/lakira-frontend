import { CATEGORY_DEFAULTS } from "../../../src/features/metric-categories/constants";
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

/** A real key press. Space, since Cypress's own Enter does not press a button. */
const pressKeyOn = (selector: string) => {
  cy.get(selector).focus();
  cy.press(Cypress.Keyboard.Keys.SPACE);
};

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
      cy.request("POST", "/api/proxy/metric-categories", { ...CATEGORY_DEFAULTS, name });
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
    cy.get(NEXT).should("have.attr", "aria-disabled", "true");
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

  // A browser takes the focus off a button that becomes `disabled`, which jsdom does not do, so
  // only this can show that a keyboard user keeps their place (#360, ADR-0078).
  it("keeps the focus on the button that was pressed", () => {
    cy.visit(`${LIST}&page=3`);
    expectPage(3);

    const presses = [
      { label: "Next page", opens: 4 },
      { label: "Next page", opens: 4 },
      { label: "Go to page 2", opens: 2 },
      { label: "Previous page", opens: 1 },
      { label: "Previous page", opens: 1 },
    ];
    for (const { label, opens } of presses) {
      pressKeyOn(`button[aria-label="${label}"]`);
      expectPage(opens);
      cy.focused().should("have.attr", "aria-label", label);
    }
  });

  // Cards at every width for metrics. Categories draw a table and cards, and CSS hides one of them,
  // so the focus must go to the one that shows.
  for (const { list, path, width, opens, row } of [
    { list: "metrics", path: "/metrics", width: 1280, opens: "metric", row: "button" },
    { list: "categories", path: "/metric-categories", width: 1280, opens: "category", row: "tr" },
    {
      list: "categories",
      path: "/metric-categories",
      width: 390,
      opens: "category",
      row: "button",
    },
  ]) {
    it(`goes on to the first new row after Load more: ${list} at ${width} px`, () => {
      cy.viewport(width, 844);
      cy.intercept("GET", `/api/proxy${path}?*`, (req) => {
        req.continue((res) => {
          res.setDelay(500);
        });
      });
      cy.visit(`${path}?mode=scroll&limit=2&sort=name`);

      pressKeyOn('button:contains("Load more")');
      cy.focused().should("contain.text", "Loading…");
      cy.focused().should("have.attr", "aria-label", `Open ${opens} ${NAMES[2]}`);
      cy.focused().should("be.visible").and("match", row);
      // Those were the last ones, so the button that was pressed is gone.
      cy.contains("button", "Load more").should("not.exist");
    });
  }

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
