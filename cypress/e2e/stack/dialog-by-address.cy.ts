import { DIALOG } from "../../support/dialog";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// A dialog that was opened by its address, from a bookmark or a link, closes to the page it belongs
// to. Going back, as a dialog over a page does, left the app (#392, ADR-0082). What is behind a
// dialog is known only to the browser. Needs the local stack: `npm run test:e2e:stack`.
const API = "/api/proxy";
const METRICS = "/metrics";
const CATEGORIES = "/metric-categories";
const NEW_METRIC = `${METRICS}/new`;
const DASHBOARD = "/dashboard";
const PATH = "pathname";
const VISIBLE = "be.visible";
const GONE = "not.exist";
const NAME = 'input[name="name"]';
const HEALTH = "Health";
const MY_METRICS = "My Metrics";
const MY_CATEGORIES = "My Categories";
const UNIT = 'input[name="defaultUnit"]';
const VALUE = 'input[name="logValue"]';
const SUBMIT = `${DIALOG} button[type="submit"]`;
const CLOSE = `${DIALOG} button[aria-label="Close modal"]`;
const LOADING = '[role="status"][aria-label="Loading content"]';

type Created = { data: { id: string } };

describe("A dialog that was opened by its address", () => {
  const user = newUser("dialog-address");
  let categoryPage = "";
  let metricPage = "";
  let logPath = "";
  let categoryMetricPath = "";

  const add = (path: string, body: Record<string, unknown>) =>
    cy.request<Created>("POST", `${API}${path}`, body).then(({ body: { data } }) => data.id);
  const addCategory = (name: string) =>
    add(CATEGORIES, { name, color: "#E897A3", icon: "x" }).then((id) => `${CATEGORIES}/${id}`);
  const addMetric = (name: string, category?: string) =>
    add(METRICS, {
      name,
      defaultUnit: "bpm",
      isPublic: false,
      ...(category ? { categoryId: category.split("/").at(-1) } : {}),
    });
  const addLog = (metricId: string, logValue: number) =>
    add("/metric-logs", {
      metricId,
      type: "manual",
      logValue,
      loggedAt: new Date().toISOString(),
    });

  const open = (address: string) => {
    cy.visit(address);
    cy.get(DIALOG).should(VISIBLE);
  };
  /** The dialog is gone, and its page is there with its heading. */
  const expectPage = (address: string, heading: string) => {
    cy.location(PATH).should("eq", address);
    cy.contains("h1", heading).should(VISIBLE);
    cy.get(DIALOG).should(GONE);
  };

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);
    addCategory(HEALTH).then((category) => {
      categoryPage = category;
      addMetric("Pulse", category).then((id) => {
        metricPage = `${METRICS}/${id}`;
        categoryMetricPath = `${category}/metrics/${id}`;
        addLog(id, 61.5).then((logId) => {
          logPath = `${metricPage}/logs/${logId}`;
        });
      });
    });
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(1280, 800);
  });

  describe("shows the page it belongs to when it is closed", () => {
    const cases = [
      ["a new metric", () => NEW_METRIC, () => METRICS, MY_METRICS],
      ["a metric", () => `${metricPage}/edit`, () => metricPage, "Pulse"],
      ["a new log", () => `${metricPage}/logs/new`, () => `${metricPage}/logs`, "Pulse"],
      ["a log", () => logPath, () => `${metricPage}/logs`, "Pulse"],
      ["settings", () => `${metricPage}/settings/edit`, () => `${metricPage}/settings`, "Pulse"],
      ["a new category", () => `${CATEGORIES}/new`, () => CATEGORIES, MY_CATEGORIES],
      ["a category", () => `${categoryPage}/edit`, () => categoryPage, HEALTH],
      [
        "a new metric of a category",
        () => `${categoryPage}/metrics/new`,
        () => categoryPage,
        HEALTH,
      ],
      ["a metric of a category", () => categoryMetricPath, () => categoryPage, HEALTH],
    ] as const;

    for (const [dialog, address, page, heading] of cases) {
      it(`for ${dialog}`, () => {
        open(address());
        cy.get(CLOSE).click();
        expectPage(page(), heading);
      });
    }

    it("and takes the dialog's place in the history", () => {
      cy.visit(DASHBOARD);
      open(NEW_METRIC);
      cy.get("body").type("{esc}");
      expectPage(METRICS, MY_METRICS);

      cy.go("back");
      cy.location(PATH).should("eq", DASHBOARD);
      cy.get(DIALOG).should(GONE);
    });
  });

  describe("shows what was saved", () => {
    /** Counts what is sent, and holds the page that follows, so the moment in between is seen. */
    const saveOnce = (page: string) => {
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      cy.intercept({ method: /^(POST|PUT|PATCH)$/, url: `**${API}/**` }).as("saves");
      cy.intercept({ method: "GET", pathname: page, headers: { rsc: "1" } }, () => held);

      cy.get(SUBMIT).click();
      cy.get(LOADING).should(VISIBLE);
      cy.get(DIALOG).should(GONE);
      cy.then(() => release());
      cy.get("@saves.all").should("have.length", 1);
    };

    it("for a new metric", () => {
      open(NEW_METRIC);
      cy.get(NAME).type("Sleep");
      cy.get(UNIT).type("h");
      saveOnce(METRICS);
      expectPage(METRICS, MY_METRICS);
      cy.contains("tr", "Sleep").should(VISIBLE);
    });

    it("for a metric, whose heading is on the page behind the dialog too", () => {
      addMetric("Steps").then((id) => {
        const page = `${METRICS}/${id}`;
        open(`${page}/edit`);
        cy.get(NAME).clear().type("Walks");
        saveOnce(page);
        expectPage(page, "Walks");
      });
    });

    it("for a new log", () => {
      const page = `${metricPage}/logs`;
      open(`${page}/new`);
      cy.get(VALUE).clear().type("77.5");
      saveOnce(page);
      expectPage(page, "Pulse");
      cy.contains("tr", "77.5").should(VISIBLE);
    });

    it("for a metric's settings", () => {
      const page = `${metricPage}/settings`;
      open(`${page}/edit`);
      cy.contains("label", "Show on Dashboard")
        .invoke("attr", "for")
        .then((id) => {
          cy.get(`[id="${id}"]`).then(($switch) => {
            const shown = $switch.attr("aria-checked") !== "true";
            cy.wrap($switch).click();
            cy.get(`[id="${id}"]`).should("have.attr", "aria-checked", String(shown));
            saveOnce(page);
            expectPage(page, "Pulse");
            cy.contains("Show on Dashboard")
              .parent()
              .should("contain.text", shown ? "True" : "False");
          });
        });
    });

    it("for a new category", () => {
      open(`${CATEGORIES}/new`);
      cy.get(NAME).type("Sport");
      saveOnce(CATEGORIES);
      expectPage(CATEGORIES, MY_CATEGORIES);
      cy.contains("tr", "Sport").should(VISIBLE);
    });

    it("for a category", () => {
      addCategory("Food").then((page) => {
        open(`${page}/edit`);
        cy.get(NAME).clear().type("Meals");
        saveOnce(page);
        expectPage(page, "Meals");
      });
    });
  });

  describe("leaves for a page that still exists after a deletion", () => {
    const pressDelete = () => cy.get(DIALOG).contains("button", "Delete").click();

    it("of a metric", () => {
      addMetric("Gone").then((id) => {
        // Its own page is before the dialog, and going back there said "Page not found".
        cy.visit(`${METRICS}/${id}`);
        open(`${METRICS}/${id}/edit`);
        pressDelete();
        expectPage(METRICS, MY_METRICS);
        cy.contains("tr", "Gone").should(GONE);
      });
    });

    it("of a category", () => {
      addCategory("Leaving").then((page) => {
        open(`${page}/edit`);
        pressDelete();
        expectPage(CATEGORIES, MY_CATEGORIES);
        cy.contains("tr", "Leaving").should(GONE);
      });
    });

    it("of a category's metric", () => {
      addMetric("Balance", categoryPage).then((id) => {
        open(`${categoryPage}/metrics/${id}`);
        pressDelete();
        expectPage(categoryPage, HEALTH);
        cy.contains("Balance").should(GONE);
      });
    });
  });

  // One page back was the sign-in page, which sent the user to the dialog again.
  it("closes for good after signing in on the way to it", () => {
    cy.clearCookies();
    cy.visit(NEW_METRIC);
    cy.location(PATH).should("eq", "/login");
    cy.get('input[name="email"]').type(user.email);
    cy.get('input[name="password"]').type(user.password, { log: false });
    cy.get('form button[type="submit"]').click();

    cy.location(PATH).should("eq", NEW_METRIC);
    cy.get(CLOSE).click();
    expectPage(METRICS, MY_METRICS);
  });

  // Sorted and not searched: a list with a search puts its own address back under a dialog (#409).
  it("still goes back to the list as it was when it was opened there and then reloaded", () => {
    const query = "?sort=name";
    cy.visit(`${CATEGORIES}${query}`);
    cy.contains("tr", HEALTH).should(VISIBLE);
    cy.contains("button", "Create Category").click();
    cy.get(DIALOG).should(VISIBLE);
    cy.location(PATH).should("eq", `${CATEGORIES}/new`);
    cy.reload();
    // The dialog is the whole page now.
    cy.contains("h1", "Add Category").should(VISIBLE);
    cy.get(CLOSE).click();

    expectPage(CATEGORIES, MY_CATEGORIES);
    cy.location("search").should("eq", query);
  });
});
