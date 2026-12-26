import { CATEGORY_DEFAULTS } from "../../../src/features/metric-categories/constants";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// Adding, editing and deleting a metric from its category's page, which stays behind the dialog
// (#344, #366). Whether a dialog opens over a page is the router's decision, from the folders under
// `src/app`, so only a browser shows it. Needs the local stack: `npm run test:e2e:stack`.
const STAMP = Date.now();
const CATEGORY_NAME = `Health ${STAMP}`;
const METRICS = "/api/proxy/metrics";
const VISIBLE = "be.visible";
const GONE = "not.exist";
const CONTAINS = "contain.text";
const NAME = 'input[name="name"]';
const DIALOG = '[role="dialog"]';
const PICKER = ".category-select-preview";
const NEW_METRIC = "Add Metric";
const SAVE = 'button[aria-label="Save Metric"]';
const LIST_URL = "/metric-categories";
const COUNT_COLUMN = 3;

type Created = { data: { id: string } };

describe("The metrics of a category", () => {
  const user = newUser("category-metrics");
  let categoryPage = "";
  let categoryId = "";

  const addCategory = (name: string) =>
    cy
      .request<Created>("POST", "/api/proxy/metric-categories", {
        ...CATEGORY_DEFAULTS,
        name,
      })
      .then(({ body }) => body.data.id);

  const addMetric = (name: string, category = categoryId) =>
    cy.request<Created>("POST", METRICS, {
      name,
      defaultUnit: "kg",
      categoryId: category,
      isPublic: false,
    });

  // A page that loads again forgets every list, so these move by the app's own links.
  const follow = (href: string) => {
    cy.get(`a[href="${href}"]:visible`).first().click();
    cy.location("pathname").should("eq", href);
  };
  const backToCategories = () => {
    cy.get('button[aria-label="Back to categories"]').click();
    cy.viewport(1280, 800);
  };
  const expectCount = (category: string, count: string) =>
    cy.contains("tr", category).find("td").eq(COUNT_COLUMN).should("have.text", count);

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
    addCategory(CATEGORY_NAME).then((id) => {
      categoryId = id;
      categoryPage = `${LIST_URL}/${id}`;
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
    cy.get(DIALOG).find(PICKER).should(CONTAINS, CATEGORY_NAME);
    cy.get(NAME).type("Weight");
    cy.get('input[name="defaultUnit"]').type("kg");
    cy.get(SAVE).click();

    cy.get(DIALOG).should(GONE);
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
    cy.get(DIALOG).find(PICKER).should(CONTAINS, CATEGORY_NAME);
  });

  it("edits a metric over the category's page", () => {
    addMetric("Sleep");
    cy.viewport(390, 844);
    cy.visit(categoryPage);
    pressOnCard("Sleep", "Edit");

    expectDialogOverPage("Edit Metric");
    cy.get(NAME).should("have.value", "Sleep").clear().type("Rest");
    cy.get(SAVE).click();

    cy.get(DIALOG).should(GONE);
    cy.location("pathname").should("eq", categoryPage);
    cy.contains("li", "Rest").should(VISIBLE);
    cy.contains("li", "Sleep").should(GONE);
  });

  it("deletes a metric from its card", () => {
    addMetric("Steps");
    addMetric("Water");
    cy.viewport(390, 844);
    cy.visit(categoryPage);
    pressOnCard("Steps", "Delete");

    cy.contains("li", "Steps").should(GONE);
    cy.contains("li", "Water").should(VISIBLE);
    cy.reload();
    cy.contains("li", "Water").should(VISIBLE);
    cy.contains("li", "Steps").should(GONE);
  });

  // Each list is kept for 30 seconds, so one that a change forgot showed the old number of metrics
  // (#368), or the old category (#387).
  it("counts a metric in the categories list as soon as it is added or deleted", () => {
    const category = `Counted ${STAMP}`;
    addCategory(category);
    cy.visit(LIST_URL);
    expectCount(category, "0");

    cy.contains("tr", category).click();
    cy.contains("button", "Create a metric").click();
    cy.get(NAME).type("Pulse");
    cy.get('input[name="defaultUnit"]').type("bpm");
    cy.get(SAVE).click();
    cy.get(DIALOG).should(GONE);
    backToCategories();
    expectCount(category, "1");

    cy.contains("tr", category).click();
    cy.contains("tr", "Pulse").should(VISIBLE);
    cy.viewport(390, 844);
    pressOnCard("Pulse", "Delete");
    cy.contains("li", "Pulse").should(GONE);
    backToCategories();
    expectCount(category, "0");
  });

  it("counts a metric in the category it is moved to, and no longer in the one it left", () => {
    const from = `Left ${STAMP}`;
    const to = `Entered ${STAMP}`;
    addCategory(to);
    addCategory(from).then((id) => addMetric("Stretch", id));
    cy.visit(LIST_URL);
    expectCount(from, "1");
    expectCount(to, "0");

    cy.contains("tr", from).click();
    cy.contains("tr", "Stretch").should(VISIBLE);
    cy.viewport(390, 844);
    pressOnCard("Stretch", "Edit");
    cy.get(DIALOG).find('button[aria-label="Clear selected category"]').click();
    cy.get(DIALOG).find('input[role="combobox"]').type(to);
    cy.contains("[role=option]", to).click();
    cy.get(DIALOG).find(PICKER).should(CONTAINS, to);
    cy.get(SAVE).click();
    cy.get(DIALOG).should(GONE);

    backToCategories();
    expectCount(from, "0");
    expectCount(to, "1");
  });

  it("shows a renamed or deleted category on the metrics page at once", () => {
    const before = `Before ${STAMP}`;
    const after = `After ${STAMP}`;
    addCategory(before).then((id) => addMetric("Posture", id));
    cy.visit("/metrics");
    cy.contains("tr", "Posture").should(CONTAINS, before);

    follow(LIST_URL);
    cy.contains("tr", before).click();
    cy.get('button[aria-label="Edit Category"]').click();
    cy.get(DIALOG).find(NAME).should("have.value", before).clear().type(after);
    cy.get(DIALOG).contains("button", "Save").click();
    cy.get(DIALOG).should(GONE);
    follow("/metrics");
    cy.contains("tr", "Posture").should(CONTAINS, after);

    follow(LIST_URL);
    cy.contains("tr", after).should(VISIBLE);
    cy.viewport(390, 844);
    pressOnCard(after, "Delete");
    cy.contains("li", after).should(GONE);
    cy.viewport(1280, 800);
    follow("/metrics");
    cy.contains("tr", "Posture").should("not.contain.text", after);
  });
});
