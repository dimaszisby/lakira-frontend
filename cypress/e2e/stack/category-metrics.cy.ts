import { CATEGORY_DEFAULTS } from "../../../src/features/metric-categories/constants";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// Adding, editing and deleting a metric from its category's page, which stays behind the dialog
// (#344, #366). Whether a dialog opens over a page is the router's decision, from the folders under
// `src/app`, so only a browser shows it. Needs the local stack: `npm run test:e2e:stack`.
const STAMP = Date.now();
const CATEGORY_NAME = `Health ${STAMP}`;
const METRICS = "/api/proxy/metrics";
const VISIBLE = "be.visible";
const DIALOG = '[role="dialog"]';
const PICKER = ".category-select-preview";
const NEW_METRIC = "Add Metric";
const SAVE = 'button[aria-label="Save Metric"]';

type Created = { data: { id: string } };

describe("The metrics of a category", () => {
  const user = newUser("category-metrics");
  let categoryPage = "";
  let categoryId = "";

  const addMetric = (name: string) =>
    cy.request<Created>("POST", METRICS, {
      name,
      defaultUnit: "kg",
      categoryId,
      isPublic: false,
    });

  /** The dialog is over the category's page, whose name is still the only h1. */
  const expectDialogOverPage = (title: string) => {
    cy.get(`${DIALOG} h2`).should("have.text", title);
    cy.get("h1").should("have.length", 1).and("have.text", CATEGORY_NAME);
  };

  const pressOnCard = (metric: string, action: "Edit" | "Delete") => {
    cy.contains("li", metric).within(() => {
      cy.get('button[aria-label="More actions"]').click();
      cy.get(`button[aria-label="${action}"]`).click();
    });
  };

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);
    cy.request<Created>("POST", "/api/proxy/metric-categories", {
      name: CATEGORY_NAME,
      color: CATEGORY_DEFAULTS.color,
      icon: CATEGORY_DEFAULTS.icon,
    }).then(({ body }) => {
      categoryId = body.data.id;
      categoryPage = `/metric-categories/${categoryId}`;
    });
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(1280, 800);
  });

  it("adds a metric to the category it is opened from", () => {
    cy.visit(categoryPage);
    cy.contains("button", "Create a metric").click();

    cy.location("pathname").should("eq", `${categoryPage}/metrics/new`);
    expectDialogOverPage(NEW_METRIC);
    cy.get(DIALOG).find(PICKER).should("contain.text", CATEGORY_NAME);
    cy.get('input[name="name"]').type("Weight");
    cy.get('input[name="defaultUnit"]').type("kg");
    cy.get(SAVE).click();

    cy.get(DIALOG).should("not.exist");
    cy.location("pathname").should("eq", categoryPage);
    cy.contains("tr", "Weight").should(VISIBLE);
  });

  it("keeps the category when the page is reloaded with the dialog open", () => {
    cy.visit(categoryPage);
    cy.contains("button", NEW_METRIC).click();
    expectDialogOverPage(NEW_METRIC);

    cy.reload();

    // The dialog is the whole page now, so its title is the h1 (ADR-0032).
    cy.get("h1").should("have.length", 1).and("have.text", NEW_METRIC);
    cy.get(DIALOG).find(PICKER).should("contain.text", CATEGORY_NAME);
  });

  it("edits a metric over the category's page", () => {
    addMetric("Sleep");
    cy.viewport(390, 844);
    cy.visit(categoryPage);
    pressOnCard("Sleep", "Edit");

    expectDialogOverPage("Edit Metric");
    cy.get('input[name="name"]').should("have.value", "Sleep").clear().type("Rest");
    cy.get(SAVE).click();

    cy.get(DIALOG).should("not.exist");
    cy.location("pathname").should("eq", categoryPage);
    cy.contains("li", "Rest").should(VISIBLE);
    cy.contains("li", "Sleep").should("not.exist");
  });

  it("deletes a metric from its card", () => {
    addMetric("Steps");
    addMetric("Water");
    cy.viewport(390, 844);
    cy.visit(categoryPage);
    pressOnCard("Steps", "Delete");

    cy.contains("li", "Steps").should("not.exist");
    cy.contains("li", "Water").should(VISIBLE);
    cy.reload();
    cy.contains("li", "Water").should(VISIBLE);
    cy.contains("li", "Steps").should("not.exist");
  });
});
