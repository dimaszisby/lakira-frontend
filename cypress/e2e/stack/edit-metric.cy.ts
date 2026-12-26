import { CATEGORY_DEFAULTS } from "../../../src/features/metric-categories/constants";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// Editing a metric keeps the category it is in (#367). The backend answers "no category" when a
// request does not ask for one, and the form saved that, so this reads the category back from the
// real backend. The category's own page has the same check in `category-metrics.cy.ts`. Needs the
// local stack: `npm run test:e2e:stack`.
const CATEGORY_NAME = `Health ${Date.now()}`;
const METRICS = "/api/proxy/metrics";
const VISIBLE = "be.visible";
const DIALOG = '[role="dialog"]';
const PICKER = ".category-select-preview";
const NAME = 'input[name="name"]';
const SAVE = 'button[aria-label="Save Metric"]';
const EDIT = 'button[aria-label="Edit Metric"]';

type Created = { data: { id: string } };
type Detail = { data: { name: string; category: { name: string } | null } };

describe("Editing a metric that is in a category", () => {
  const user = newUser("edit-metric");
  let categoryId = "";

  const addMetric = (name: string) =>
    cy
      .request<Created>("POST", METRICS, {
        name,
        defaultUnit: "h",
        categoryId,
        isPublic: false,
      })
      .then(({ body }) => body.data.id);

  const expectStored = (metricId: string, name: string, category: string | null) => {
    cy.request<Detail>(`${METRICS}/${metricId}?include=category`).then(({ body }) => {
      expect(body.data.name, "the stored name").to.equal(name);
      expect(body.data.category?.name ?? null, "the stored category").to.equal(category);
    });
  };

  const rename = (from: string, to: string) => {
    cy.get(DIALOG).find(PICKER).should("contain.text", CATEGORY_NAME);
    cy.get(NAME).should("have.value", from).clear().type(to);
    cy.get(SAVE).click();
    cy.get(DIALOG).should("not.exist");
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
    });
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(1280, 800);
  });

  it("keeps the category when it is renamed from its own page", () => {
    addMetric("Sleep").then((metricId) => {
      cy.visit(`/metrics/${metricId}`);
      cy.get(EDIT).click();
      rename("Sleep", "Rest");

      cy.contains("h1", "Rest").should(VISIBLE);
      cy.get("main").contains(CATEGORY_NAME).should(VISIBLE);
      expectStored(metricId, "Rest", CATEGORY_NAME);
    });
  });

  it("keeps the category when it is renamed from its card on the metrics page", () => {
    addMetric("Steps").then((metricId) => {
      cy.viewport(390, 844);
      cy.visit("/metrics");
      cy.contains("li", "Steps").within(() => {
        cy.get('button[aria-label="More actions"]').click();
        cy.get('button[aria-label="Edit"]').click();
      });
      rename("Steps", "Walks");

      cy.contains("li", "Walks").should(VISIBLE).and("contain.text", CATEGORY_NAME);
      expectStored(metricId, "Walks", CATEGORY_NAME);
    });
  });

  it("takes the metric out of its category when the user clears it", () => {
    addMetric("Water").then((metricId) => {
      cy.visit(`/metrics/${metricId}`);
      cy.get(EDIT).click();
      cy.get(DIALOG).find('button[aria-label="Clear selected category"]').click();
      cy.get(DIALOG).find(PICKER).should("not.exist");
      cy.get(SAVE).click();

      cy.get(DIALOG).should("not.exist");
      cy.get("main").contains(CATEGORY_NAME).should("not.exist");
      expectStored(metricId, "Water", null);
    });
  });

  // Going back led to the page of the metric that is gone, which said "Page not found" (#391).
  for (const [tab, path] of [
    ["overview", ""],
    ["logs", "/logs"],
  ] as const) {
    it(`returns to the metrics list when a metric is deleted on its ${tab} tab`, () => {
      const name = `Gone from ${tab}`;
      addMetric(name).then((metricId) => {
        cy.visit(`/metrics/${metricId}${path}`);
        cy.get(EDIT).click();
        cy.get(DIALOG).contains("button", "Delete Metric").click();

        cy.location("pathname").should("eq", "/metrics");
        cy.contains("h1", "My Metrics").should(VISIBLE);
        cy.get(DIALOG).should("not.exist");
        cy.contains("tr", name).should("not.exist");
      });
    });
  }
});
