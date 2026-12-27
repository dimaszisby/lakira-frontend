import { DIALOG } from "../../support/dialog";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// A page stays on screen behind a dialog that has an address of its own. A list with a search put its
// own address back in the bar, so that a reload closed the dialog, and the list behind it lost its
// sort and its page (#409, ADR-0084). Which address a page is given while a dialog is over it is the
// router's decision, so only a browser shows it. Needs the local stack: `npm run test:e2e:stack`.
const API = "/api/proxy";
const METRICS = "/metrics";
const CATEGORIES = "/metric-categories";
const LOGS = "/metric-logs";
const PATH = "pathname";
const VISIBLE = "be.visible";
const GONE = "not.exist";
const ROWS = "main tbody tr";
const NAME = 'input[name="name"]';
const CLOSE = `${DIALOG} button[aria-label="Close modal"]`;
const SUBMIT = `${DIALOG} button[type="submit"]`;
const SEARCH = 'main input[type="search"]';

/**
 * A list waits a third of a second after the last key before it changes the address. Nothing on the
 * page tells that it is not going to, so this waits longer than that.
 */
const settle = () => {
  // eslint-disable-next-line cypress/no-unnecessary-waiting
  cy.wait(1000);
};

type Created = { data: { id: string } };
type ListCase = {
  list: string;
  /** What the list asks the backend. */
  endpoint: string;
  page: () => string;
  query: string;
  /** The rows that the search finds, in the order of its sort. */
  rows: string[];
  button: string;
  dialog: () => string;
};

describe("A dialog over a list with a search", () => {
  const user = newUser("dialog-over-list");
  let categoryPage = "";
  let metricPage = "";

  const add = (path: string, body: Record<string, unknown>) =>
    cy.request<Created>("POST", `${API}${path}`, body).then(({ body: { data } }) => data.id);

  const PULSES = ["Pulse A", "Pulse B", "Pulse C"];
  const LISTS: ListCase[] = [
    {
      list: "Metrics",
      endpoint: METRICS,
      page: () => METRICS,
      query: "?mode=pages&q=Pulse&sort=name",
      rows: PULSES,
      button: "Create Metric",
      dialog: () => `${METRICS}/new`,
    },
    {
      list: "Categories",
      endpoint: CATEGORIES,
      page: () => CATEGORIES,
      query: "?mode=pages&q=Health&sort=name",
      rows: ["Health A", "Health B", "Health C"],
      button: "Create Category",
      dialog: () => `${CATEGORIES}/new`,
    },
    {
      list: "a category's metrics",
      endpoint: METRICS,
      page: () => categoryPage,
      query: "?mode=pages&q=Pulse&sort=name",
      rows: PULSES,
      button: "Add Metric",
      dialog: () => `${categoryPage}/metrics/new`,
    },
    {
      list: "a metric's logs",
      endpoint: LOGS,
      page: () => `${metricPage}/logs`,
      query: "?q=61.5&sort=loggedAt",
      rows: ["61.5"],
      button: "Add Logs",
      dialog: () => `${metricPage}/logs/new`,
    },
  ];

  const expectRows = (rows: string[]) => {
    cy.get(ROWS).should(($rows) => {
      expect($rows).to.have.length(rows.length);
      rows.forEach((text, index) => expect($rows.eq(index)).to.contain.text(text));
    });
  };
  const expectAddress = (path: string, query: string) => {
    cy.location(PATH).should("eq", path);
    cy.location("search").should("eq", query);
  };
  const expectOpen = () => {
    cy.get(DIALOG).should(VISIBLE);
    settle();
  };
  const press = (name: string) => cy.contains("main button", name).click();

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);
    for (const name of ["Health C", "Health A", "Money"]) {
      add(CATEGORIES, { name, color: "#E897A3", icon: "x" });
    }
    add(CATEGORIES, { name: "Health B", color: "#E897A3", icon: "x" }).then((categoryId) => {
      categoryPage = `${CATEGORIES}/${categoryId}`;
      for (const name of ["Pulse C", "Pulse A", "Water"]) {
        add(METRICS, { name, defaultUnit: "bpm", isPublic: false, categoryId });
      }
      add(METRICS, { name: "Pulse B", defaultUnit: "bpm", isPublic: false, categoryId }).then(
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

  for (const { list, endpoint, page, query, rows, button, dialog } of LISTS) {
    it(`keeps its address, and ${list} as it was`, () => {
      cy.visit(`${page()}${query}`);
      expectRows(rows);
      settle();
      cy.intercept({ method: "GET", pathname: `${API}${endpoint}` }).as("asked");

      press(button);
      expectOpen();
      expectAddress(dialog(), "");
      expectRows(rows);
      cy.get("@asked.all").should("have.length", 0);

      // The address leads to the dialog. The list is not behind it then.
      cy.reload();
      cy.get(DIALOG).should(VISIBLE);
      cy.get(ROWS).should(GONE);
      cy.location(PATH).should("eq", dialog());

      cy.get(CLOSE).click();
      cy.get(DIALOG).should(GONE);
      expectAddress(page(), query);
      expectRows(rows);
    });
  }

  it("is there again after Back and Forward", () => {
    const [{ page, query, rows, button, dialog }] = LISTS;
    cy.visit(`${page()}${query}`);
    expectRows(rows);
    press(button);
    expectOpen();

    cy.go("back");
    cy.get(DIALOG).should(GONE);
    expectAddress(page(), query);
    settle();

    cy.go("forward");
    cy.get(DIALOG).should(VISIBLE);
    cy.location(PATH).should("eq", dialog());
  });

  describe("keeps its address when it edits a row", () => {
    const [metrics, categories, , logs] = LISTS;
    // On a phone the rows are cards, and a card's actions are behind a button.
    const pressEdit = (row: string) => {
      cy.contains("main li", row).within(() => {
        cy.get('button[aria-label="More actions"]').click();
        cy.get('button[aria-label="Edit"]').click();
      });
    };
    const expectKept = ({ page, query }: ListCase, dialog: RegExp) => {
      expectOpen();
      cy.location(PATH).should("match", dialog);
      cy.location("search").should("eq", "");
      cy.get(CLOSE).click();
      cy.get(DIALOG).should(GONE);
      expectAddress(page(), query);
    };

    it("of Metrics", () => {
      cy.viewport(390, 844);
      cy.visit(`${metrics.page()}${metrics.query}`);
      pressEdit("Pulse B");
      expectKept(metrics, /^\/metrics\/[^/]+\/edit$/);
    });

    it("of Categories", () => {
      cy.viewport(390, 844);
      cy.visit(`${categories.page()}${categories.query}`);
      pressEdit("Health B");
      expectKept(categories, /^\/metric-categories\/[^/]+\/edit$/);
    });

    it("of a metric's logs", () => {
      cy.visit(`${logs.page()}${logs.query}`);
      cy.contains(ROWS, "61.5").click();
      expectKept(logs, /^\/metrics\/[^/]+\/logs\/(?!new$)[^/]+$/);
    });
  });

  it("shows what was saved on the list, which still has its search", () => {
    const [{ page, query, rows, button }] = LISTS;
    cy.visit(`${page()}${query}`);
    expectRows(rows);
    press(button);
    cy.get(NAME).type("Pulse D");
    cy.get('input[name="defaultUnit"]').type("bpm");
    cy.get(SUBMIT).click();

    cy.get(DIALOG).should(GONE);
    expectAddress(page(), query);
    cy.get(SEARCH).should("have.value", "Pulse");
    expectRows([...rows, "Pulse D"]);
  });

  it("leaves the chart behind it with its period", () => {
    const query = "?viz-bucket=1w&viz-range=90d";
    const chart = () => `${API}/analytics${metricPage}`;
    cy.intercept({ method: "GET", pathname: chart() }).as("chart");
    cy.visit(`${metricPage}${query}`);
    cy.wait("@chart").its("request.query.last").should("eq", "90d");

    cy.get('button[aria-label="Edit Metric"]').click();
    expectOpen();
    expectAddress(`${metricPage}/edit`, "");
    cy.get("@chart.all").should("have.length", 1);
  });
});
