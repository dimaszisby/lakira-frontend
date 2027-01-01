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
const HAS_VALUE = "have.value";
const HAS_ATTR = "have.attr";
const NAME = 'input[name="name"]';
const UNIT = 'input[name="defaultUnit"]';
const DESCRIPTION = 'textarea[name="description"]';
const CATEGORY_FIELD = 'input[role="combobox"][placeholder^="Search category"]';
const OPTION = "[role=option]";
const ACTIVE = "data-active-item";
const CREATE_METRIC = 'button[aria-label="Create Metric"]';
const METRICS_URL = "/metrics";
const NEW_METRIC_URL = `${METRICS_URL}/new`;
const DIALOG = '[role="dialog"]';
const PICKER = ".category-select-preview";
const NEW_METRIC = "Add Metric";
const SAVE = 'button[aria-label="Save Metric"]';
const LIST_URL = "/metric-categories";
const COUNT_COLUMN = 3;
const EDIT_CATEGORY = 'button[aria-label="Edit Category"]';
const PATH = "pathname";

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
    cy.location(PATH).should("eq", href);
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

  /** Ariakit learns about an option just after it shows, so a press that did nothing is repeated. */
  const arrowDownTo = (option: () => Cypress.Chainable<JQuery>, presses = 5) => {
    cy.focused().type("{downArrow}");
    option().then(($option) => {
      if (presses > 1 && !$option.is(`[${ACTIVE}]`)) arrowDownTo(option, presses - 1);
    });
  };

  /** What the browser hands a screen reader about an element, which `find` names in its page. */
  const accessibilityOf = (find: string) => {
    const ask = (command: string, params: object) =>
      Cypress.automation("remote:debugger:protocol", { command, params });
    return cy.then(async () => {
      const { result } = await ask("Runtime.evaluate", {
        expression: `document.querySelector("iframe.aut-iframe").contentDocument${find}`,
      });
      const { nodes } = await ask("Accessibility.getPartialAXTree", {
        objectId: result.objectId,
        fetchRelatives: false,
      });
      return nodes[0] as {
        description?: { value: string };
        properties?: { name: string; value: { value: unknown } }[];
      };
    });
  };

  /** What is said with the Category field, after its name (#440). */
  const expectDescription = (text: string) => {
    cy.get(`${DIALOG} .sr-only[role="status"]`).should("have.text", text);
    accessibilityOf(`.querySelector('${DIALOG} input[role="combobox"]')`).should((node) => {
      expect(node.description?.value).to.equal(text);
    });
  };

  /** Whether the category's row in the open list is said to be the chosen one (#455). */
  const expectSelected = (category: string, isSelected: boolean) => {
    accessibilityOf(
      `.evaluate('//*[@role="option"][contains(., "${category}")]',
        document.querySelector("iframe.aut-iframe").contentDocument, null, 9).singleNodeValue`,
    ).should((node) => {
      const selected = node.properties?.find(({ name }) => name === "selected");
      expect(selected?.value.value, `${category} is selected`).to.equal(isSelected);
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

    cy.location(PATH).should("eq", `${categoryPage}/metrics/new`);
    expectDialogOverPage(NEW_METRIC);
    cy.get(DIALOG).find(PICKER).should(CONTAINS, CATEGORY_NAME);
    cy.get(NAME).type("Weight");
    cy.get(UNIT).type("kg");
    cy.get(SAVE).click();

    cy.get(DIALOG).should(GONE);
    cy.location(PATH).should("eq", categoryPage);
    cy.contains("tr", "Weight").should(VISIBLE);
  });

  // "Create" was a plain button in the list box: the arrow keys missed it, and axe refused it (#382).
  it("adds a metric to a new category, which the picker creates from the keyboard", () => {
    const category = `Growth ${STAMP}`;
    const create = () => cy.contains(OPTION, `Create "${category}"`);
    addMetric("Waist");
    cy.visit(METRICS_URL);
    // The list comes after the page's code runs, and the button does nothing before that.
    cy.contains("tr", "Waist").should(VISIBLE);
    cy.get(CREATE_METRIC).click();
    cy.get(NAME).type("Height");
    cy.get(UNIT).type("cm");
    cy.get(CATEGORY_FIELD).type(category);

    create().should(VISIBLE);
    cy.checkPageA11y("new metric, category picker offers to create");
    arrowDownTo(create);
    create().should(HAS_ATTR, ACTIVE);
    cy.focused().type("{enter}");

    cy.get(PICKER).should(CONTAINS, category);
    cy.get(SAVE).click();
    cy.location(PATH).should("eq", METRICS_URL);
    cy.contains("tr", "Height").should(CONTAINS, category);
  });

  // Closing the list took the focus back, which opened it again (#400).
  it("lets the user leave the category field while its list is open", () => {
    const openList = () => {
      cy.get(CATEGORY_FIELD).click();
      cy.contains(OPTION, CATEGORY_NAME).should(VISIBLE);
    };
    const expectLeft = () => {
      cy.focused().should(HAS_ATTR, "name", "description");
      cy.get("[role=listbox]").should("not.be.visible");
    };
    cy.visit(NEW_METRIC_URL);

    openList();
    cy.press(Cypress.Keyboard.Keys.TAB);
    expectLeft();

    openList();
    cy.get(DESCRIPTION).click();
    expectLeft();
  });

  // The text was dropped, and the metric saved without a category (#401).
  it("saves a typed category that Enter chooses, and not one that is only typed", () => {
    const openForm = (name: string) => {
      cy.visit(METRICS_URL);
      cy.contains("tr", "Breath").should(VISIBLE);
      cy.get(CREATE_METRIC).click();
      cy.get(NAME).type(name);
      cy.get(UNIT).type("bpm");
      cy.get(CATEGORY_FIELD).type(CATEGORY_NAME.toLowerCase());
      cy.contains(OPTION, CATEGORY_NAME).should(HAS_ATTR, ACTIVE);
    };
    addMetric("Breath");

    openForm("Oxygen");
    cy.focused().type("{enter}");
    cy.get(PICKER).should(CONTAINS, CATEGORY_NAME);
    cy.get(SAVE).click();
    cy.get(DIALOG).should(GONE);
    cy.contains("tr", "Oxygen").should(CONTAINS, CATEGORY_NAME);

    openForm("Glucose");
    cy.intercept("POST", "/api/proxy/metrics", cy.spy().as("saving"));
    // Forced, as the button is off as soon as the press leaves the field.
    cy.get(SAVE).click({ force: true });
    cy.contains("Choose a category from the list, or clear the text.").should(VISIBLE);
    cy.get(SAVE).should("be.disabled");
    cy.checkPageA11y("new metric, category typed but not chosen");
    cy.get("@saving").should("not.have.been.called");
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
    cy.get(NAME).should(HAS_VALUE, "Sleep").clear().type("Rest");
    cy.get(SAVE).click();

    cy.get(DIALOG).should(GONE);
    cy.location(PATH).should("eq", categoryPage);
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
    cy.get(UNIT).type("bpm");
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
    expectDescription(`Chosen category: ${from}`);
    cy.get(DIALOG).find('input[role="combobox"]').click();
    cy.contains(OPTION, to).should(VISIBLE);
    expectSelected(from, true);
    expectSelected(to, false);
    // A browser takes the active row for the selected one when the page does not say.
    arrowDownTo(() => cy.contains(OPTION, to), 15);
    cy.contains(OPTION, to).should(HAS_ATTR, ACTIVE);
    expectSelected(to, false);
    expectSelected(from, true);
    cy.get(DIALOG).find('button[aria-label="Clear selected category"]').click();
    expectDescription("No category chosen");
    cy.get(DIALOG).find('input[role="combobox"]').type(to);
    cy.contains(OPTION, to).click();
    cy.get(DIALOG).find(PICKER).should(CONTAINS, to);
    expectDescription(`Chosen category: ${to}`);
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
    cy.visit(METRICS_URL);
    cy.contains("tr", "Posture").should(CONTAINS, before);

    follow(LIST_URL);
    cy.contains("tr", before).click();
    cy.get(EDIT_CATEGORY).click();
    cy.get(DIALOG).find(NAME).should(HAS_VALUE, before).clear().type(after);
    cy.get(DIALOG).contains("button", "Save").click();
    cy.get(DIALOG).should(GONE);
    follow(METRICS_URL);
    cy.contains("tr", "Posture").should(CONTAINS, after);

    follow(LIST_URL);
    cy.contains("tr", after).should(VISIBLE);
    cy.viewport(390, 844);
    pressOnCard(after, "Delete");
    cy.contains("li", after).should(GONE);
    cy.viewport(1280, 800);
    follow(METRICS_URL);
    cy.contains("tr", "Posture").should("not.contain.text", after);
  });

  // The page under the dialog is drawn on the server, so it has to be asked for again (#388).
  it("shows a category's new name on its own page at once", () => {
    const before = `Early ${STAMP}`;
    const after = `Late ${STAMP}`;
    addCategory(before).then((id) => {
      cy.visit(`${LIST_URL}/${id}`);
      cy.get(EDIT_CATEGORY).click();
      cy.get(DIALOG).find(NAME).should(HAS_VALUE, before).clear().type(after);
      cy.get(DIALOG).contains("button", "Save").click();

      cy.get(DIALOG).should(GONE);
      cy.contains("h1", after).should(VISIBLE);
      cy.location(PATH).should("eq", `${LIST_URL}/${id}`);
    });
  });

  it("returns to the list as it was when a category is deleted on its own page", () => {
    const category = `Leaving ${STAMP}`;
    addCategory(category);
    cy.visit(`${LIST_URL}?q=Leaving&sort=name`);
    cy.contains("tr", category).click();
    cy.contains("h1", category).should(VISIBLE);
    cy.get(EDIT_CATEGORY).click();
    cy.get(DIALOG).contains("button", "Delete Category").click();

    cy.location(PATH).should("eq", LIST_URL);
    cy.location("search").should("eq", "?q=Leaving&sort=name");
    cy.contains("h1", "My Categories").should(VISIBLE);
    cy.get(DIALOG).should(GONE);
    cy.contains("tr", category).should(GONE);

    // Back skips the page of the category that is gone.
    cy.go("back");
    cy.contains("h1", "My Categories").should(VISIBLE);
    cy.location(PATH).should("eq", LIST_URL);
  });

  it("stays on the category's page when one of its metrics is deleted there", () => {
    const category = `Staying ${STAMP}`;
    addCategory(category).then((id) => {
      addMetric("Balance", id);
      cy.viewport(390, 844);
      cy.visit(`${LIST_URL}/${id}`);
      pressOnCard("Balance", "Edit");
      cy.get(DIALOG).contains("button", "Delete Metric").click();

      cy.get(DIALOG).should(GONE);
      cy.contains("li", "Balance").should(GONE);
      cy.contains("h1", category).should(VISIBLE);
      cy.location(PATH).should("eq", `${LIST_URL}/${id}`);
    });
  });
});
