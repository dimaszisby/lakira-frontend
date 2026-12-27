import { DIALOG } from "../../support/dialog";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// The search field of a list kept its own text. It put that back in the address when a link led to the
// list without a search (#416), and a search that was due cancelled a dialog that was still loading
// (#414). ADR-0085. What the router reports and what it drops are the router's decisions, so only a
// browser shows them. Needs the local stack: `npm run test:e2e:stack`.
const API = "/api/proxy";
const METRICS = "/metrics";
const CATEGORIES = "/metric-categories";
const LOGS = "/metric-logs";
const PATH = "pathname";
const VISIBLE = "be.visible";
const GONE = "not.exist";
const COUNT = "have.length";
const VALUE = "have.value";
const ROWS = "main tbody tr";
const FIELD = 'main input[type="search"]';
const CLOSE = `${DIALOG} button[aria-label="Close modal"]`;
/** Longer than the third of a second that a list waits after the last key. */
const SLOW_MS = 1200;
/** For a search that comes after something slow. */
const timeout = 10_000;

type Created = { data: { id: string } };
type ListCase = {
  list: string;
  page: () => string;
  text: string;
  sort: string;
  /** What the search finds, and how many rows there are without it. */
  found: string[];
  all: number;
  button: string;
  dialog: () => string;
};

describe("The search of a list", () => {
  const user = newUser("list-search");
  let categoryPage = "";
  let metricPage = "";

  const add = (path: string, body: Record<string, unknown>) =>
    cy.request<Created>("POST", `${API}${path}`, body).then(({ body: { data } }) => data.id);

  const metricRows = { text: "Pulse", sort: "name", found: ["Pulse A", "Pulse B"], all: 3 };
  const METRICS_LIST: ListCase = {
    list: "Metrics",
    page: () => METRICS,
    ...metricRows,
    button: "Create Metric",
    dialog: () => `${METRICS}/new`,
  };
  const CATEGORIES_LIST: ListCase = {
    list: "Categories",
    page: () => CATEGORIES,
    text: "Health",
    sort: "name",
    found: ["Health A", "Health B"],
    all: 3,
    button: "Create Category",
    dialog: () => `${CATEGORIES}/new`,
  };
  const CATEGORY_METRICS_LIST: ListCase = {
    list: "a category's metrics",
    page: () => categoryPage,
    ...metricRows,
    button: "Add Metric",
    dialog: () => `${categoryPage}/metrics/new`,
  };
  const LOGS_LIST: ListCase = {
    list: "a metric's logs",
    page: () => `${metricPage}/logs`,
    text: "61.5",
    sort: "logValue",
    found: ["61.5"],
    all: 2,
    button: "Add Logs",
    dialog: () => `${metricPage}/logs/new`,
  };

  const expectFound = ({ text, found }: ListCase) => {
    cy.location("search", { timeout }).should("contain", `q=${text}`);
    cy.get(FIELD).should(VALUE, text);
    cy.get(ROWS).should(($rows) => {
      expect($rows).to.have.length(found.length);
      found.forEach((row, index) => expect($rows.eq(index)).to.contain.text(row));
    });
  };
  const search = ({ text }: ListCase) => cy.get(FIELD).type(text, { delay: 0 });

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);
    for (const name of ["Health A", "Money"]) {
      add(CATEGORIES, { name, color: "#E897A3", icon: "x" });
    }
    add(CATEGORIES, { name: "Health B", color: "#E897A3", icon: "x" }).then((categoryId) => {
      categoryPage = `${CATEGORIES}/${categoryId}`;
      for (const name of ["Pulse B", "Water"]) {
        add(METRICS, { name, defaultUnit: "bpm", isPublic: false, categoryId });
      }
      add(METRICS, { name: "Pulse A", defaultUnit: "bpm", isPublic: false, categoryId }).then(
        (metricId) => {
          metricPage = `${METRICS}/${metricId}`;
          // Two logs of one metric cannot have the same time.
          for (const [minutesAgo, logValue] of [61.5, 80.5].entries()) {
            const loggedAt = new Date(Date.now() - minutesAgo * 60_000).toISOString();
            add(LOGS, { metricId, type: "manual", logValue, loggedAt });
          }
        },
      );
    });
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(1280, 800);
  });

  // The menu leads to the first two. A metric's own tabs lead to the third.
  for (const listCase of [METRICS_LIST, CATEGORIES_LIST, LOGS_LIST]) {
    const { list, page, sort, all } = listCase;

    it(`is gone after the link to ${list}, and there again after Back`, () => {
      cy.visit(`${page()}?sort=${sort}`);
      cy.get(ROWS).should(COUNT, all);
      search(listCase);
      expectFound(listCase);

      cy.get(`a[href="${page()}"]`).filter(":visible").first().click();
      cy.location("search").should("eq", "");
      cy.get(FIELD).should(VALUE, "");
      cy.get(ROWS).should(COUNT, all);
      // Nothing on the page tells that the list is not going to change the address.
      // eslint-disable-next-line cypress/no-unnecessary-waiting
      cy.wait(SLOW_MS);
      cy.location("search").should("eq", "");

      cy.go("back");
      expectFound(listCase);
      cy.location("search").should("contain", `sort=${sort}`);
    });
  }

  /** The address's page takes longer to load than the list waits before it searches. */
  const slowDown = (pathname: string, query?: Record<string, string>) => {
    cy.intercept({ method: "GET", pathname, ...(query ? { query } : {}) }, (req) => {
      req.on("response", (res) => {
        res.setDelay(SLOW_MS);
      });
    }).as("loaded");
  };

  for (const listCase of [METRICS_LIST, CATEGORIES_LIST, CATEGORY_METRICS_LIST, LOGS_LIST]) {
    const { list, page, sort, all, button, dialog } = listCase;

    it(`does not cancel a dialog that is pressed right after typing: ${list}`, () => {
      cy.visit(`${page()}?sort=${sort}`);
      cy.get(ROWS).should(COUNT, all);
      slowDown(dialog());

      search(listCase);
      cy.contains("main button", button).click();

      cy.wait("@loaded");
      cy.get(DIALOG).should(VISIBLE);
      cy.location(PATH).should("eq", dialog());

      cy.get(CLOSE).click();
      cy.get(DIALOG).should(GONE);
      cy.location(PATH).should("eq", page());
      expectFound(listCase);
    });
  }

  it("does not cancel Back that is pressed right after typing", () => {
    cy.visit(`${CATEGORIES}?sort=name`);
    cy.contains(ROWS, "Health B").click();
    cy.location(PATH).should("eq", categoryPage);
    cy.get(ROWS).should(COUNT, CATEGORY_METRICS_LIST.all);
    // Closing a dialog empties the router's store of pages, so Back has to load the one before.
    cy.contains("main button", CATEGORY_METRICS_LIST.button).click();
    cy.get(DIALOG).should(VISIBLE);
    cy.get(CLOSE).click();
    cy.get(DIALOG).should(GONE);
    cy.get(ROWS).should(COUNT, CATEGORY_METRICS_LIST.all);
    slowDown(CATEGORIES);

    search(CATEGORY_METRICS_LIST);
    cy.go("back");

    cy.wait("@loaded");
    cy.contains(ROWS, "Money", { timeout }).should(VISIBLE);
    cy.location(PATH).should("eq", CATEGORIES);
    cy.get(FIELD).should(VALUE, "");
  });

  it("opens the list afresh when its link is pressed while it searches", () => {
    cy.visit(`${CATEGORIES}?sort=name`);
    cy.get(ROWS).should(COUNT, CATEGORIES_LIST.all);
    slowDown(CATEGORIES, { q: CATEGORIES_LIST.text });

    search(CATEGORIES_LIST);
    // The search is asked for and has not arrived, and the link ends it.
    cy.wait("@loaded.request");
    cy.location("search").should("eq", "?sort=name");
    cy.get(`a[href="${CATEGORIES}"]`).filter(":visible").first().click();

    cy.location("search", { timeout }).should("eq", "");
    cy.get(FIELD).should(VALUE, "");
    cy.get(ROWS).should(COUNT, CATEGORIES_LIST.all);
  });

  it("does not cancel a row that is pressed right after typing", () => {
    cy.visit(`${CATEGORIES}?sort=name`);
    cy.get(ROWS).should(COUNT, CATEGORIES_LIST.all);
    slowDown(categoryPage);

    search(CATEGORIES_LIST);
    cy.contains(ROWS, "Health B").click();

    cy.wait("@loaded");
    cy.location(PATH).should("eq", categoryPage);
  });

  it("does not lose a sort that is pressed right after typing", () => {
    cy.visit(CATEGORIES);
    cy.get(ROWS).should(COUNT, CATEGORIES_LIST.all);
    slowDown(CATEGORIES);

    search(CATEGORIES_LIST);
    cy.get('main thead button[aria-label="Sort by NAME"]').click();

    expectFound(CATEGORIES_LIST);
    cy.location("search").should("contain", "sort=name");
  });
});
