import { DIALOG } from "../../support/dialog";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// A form waits for its answer and then leaves its dialog. When the user had left it already, with Back
// or by closing it, the app went back once more, to the page before the list (#413, ADR-0086). Only a
// browser has that page. Needs the local stack: `npm run test:e2e:stack`.
const API = "/api/proxy";
const METRICS = "/metrics";
const CATEGORIES = "/metric-categories";
const NEW_METRIC = `${METRICS}/new`;
const DASHBOARD = "/dashboard";
const PATH = "pathname";
const VISIBLE = "be.visible";
const GONE = "not.exist";
const NAME = 'input[name="name"]';
const UNIT = 'input[name="defaultUnit"]';
const VALUE = 'input[name="logValue"]';
const SUBMIT = `${DIALOG} button[type="submit"]`;
const CLOSE = `${DIALOG} button[aria-label="Close modal"]`;
const EDIT_METRIC = 'button[aria-label="Edit Metric"]';
const CREATE_CATEGORY = "Create Category";
const ON_DASHBOARD = "Show on Dashboard";
const SORTED = "sort=name";

type Created = { data: { id: string } };

describe("A dialog that is left before its answer comes", () => {
  const user = newUser("leave-saving");
  let metricPage = "";
  let categoryId = "";
  let release: () => void = () => {};

  const add = (path: string, body: Record<string, unknown>) =>
    cy.request<Created>("POST", `${API}${path}`, body).then(({ body: { data } }) => data.id);
  const addMetric = (name: string, inCategory: { categoryId?: string } = {}) =>
    add(METRICS, { name, defaultUnit: "bpm", isPublic: false, ...inCategory }).then(
      (id) => `${METRICS}/${id}`,
    );

  /** Presses what sends a change. The backend does it at once, and its answer waits for `answer`. */
  const pressAndHold = (control: () => Cypress.Chainable, { sendNow = true } = {}) => {
    let sent = 0;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    cy.intercept({ method: /^(POST|PUT|PATCH|DELETE)$/, url: `**${API}/**` }, (req) => {
      sent += 1;
      if (sendNow) {
        req.continue(() => held);
        return undefined;
      }
      return held;
    }).as("change");
    control().click();
    cy.wrap(null).should(() => expect(sent, "changes sent").to.equal(1));
  };
  const save = () => pressAndHold(() => cy.get(SUBMIT));
  const pressDelete = (options?: { sendNow: boolean }) =>
    pressAndHold(() => cy.get(DIALOG).contains("button", "Delete Metric"), options);
  const answer = () => {
    cy.then(() => release());
    cy.wait("@change");
  };

  const follow = (href: string) => {
    cy.get(`a[href="${href}"]`).filter(":visible").first().click();
    cy.location(PATH).should("eq", href);
  };
  const open = (button: string) => {
    cy.contains("main button", button).click();
    cy.get(DIALOG).should(VISIBLE);
  };
  const expectLeft = (path: string) => {
    cy.get(DIALOG).should(GONE);
    cy.location(PATH).should("eq", path);
  };
  /** The user is still there a moment after the answer. Nothing tells that the app will not move. */
  const expectStill = (path: string) => {
    // eslint-disable-next-line cypress/no-unnecessary-waiting
    cy.wait(1000);
    expectLeft(path);
  };

  /** The dashboard is before the list, which is sorted, so its address has something to lose. */
  const openList = (list: string) => {
    cy.visit(DASHBOARD);
    follow(list);
    cy.get('main thead button[aria-label="Sort by NAME"]').click();
    cy.location("search").should("contain", SORTED);
  };

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);
    add(CATEGORIES, { name: "Health", color: "#E897A3", icon: "x" }).then((id) => {
      categoryId = id;
    });
    addMetric("Pulse").then((page) => {
      metricPage = page;
    });
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(1280, 800);
  });

  describe("stays where Back led, and shows what was saved", () => {
    it("for a new category", () => {
      openList(CATEGORIES);
      open(CREATE_CATEGORY);
      cy.get(NAME).type("Sport");
      save();
      cy.go("back");
      expectLeft(CATEGORIES);

      answer();
      cy.contains("tr", "Sport").should(VISIBLE);
      expectStill(CATEGORIES);
      cy.location("search").should("contain", SORTED);
    });

    it("for a new metric", () => {
      openList(METRICS);
      open("Create Metric");
      cy.get(NAME).type("Sleep");
      cy.get(UNIT).type("h");
      save();
      cy.go("back");
      expectLeft(METRICS);

      answer();
      cy.contains("tr", "Sleep").should(VISIBLE);
      expectStill(METRICS);
      cy.location("search").should("contain", SORTED);
    });

    it("for a metric, whose name is on its own page", () => {
      addMetric("Steps").then((page) => {
        cy.visit(METRICS);
        cy.contains("tr", "Steps").click();
        cy.location(PATH).should("eq", page);
        cy.get(EDIT_METRIC).click();
        cy.get(NAME).clear().type("Walks");
        save();
        cy.go("back");
        expectLeft(page);

        answer();
        cy.contains("h1", "Walks").should(VISIBLE);
        expectStill(page);
      });
    });

    it("for a new log", () => {
      cy.visit(metricPage);
      follow(`${metricPage}/logs`);
      open("Add Logs");
      cy.get(VALUE).clear().type("77.5");
      save();
      cy.go("back");
      expectLeft(`${metricPage}/logs`);

      answer();
      cy.contains("tr", "77.5").should(VISIBLE);
      expectStill(`${metricPage}/logs`);
    });

    it("for a metric's settings", () => {
      cy.visit(metricPage);
      follow(`${metricPage}/settings`);
      cy.contains(ON_DASHBOARD).parent().should("contain.text", "True");
      cy.get('button[aria-label="Edit Metric Settings"]').click();
      cy.get(DIALOG)
        .contains("label", ON_DASHBOARD)
        .invoke("attr", "for")
        .then((id) => {
          cy.get(`[id="${id}"]`).click();
          cy.get(`[id="${id}"]`).should("have.attr", "aria-checked", "false");
        });
      save();
      cy.go("back");
      expectLeft(`${metricPage}/settings`);

      answer();
      cy.contains(ON_DASHBOARD).parent().should("contain.text", "False");
      expectStill(`${metricPage}/settings`);
    });
  });

  describe("stays on the list when it was closed", () => {
    const WAYS = [
      ["with its button", "Garden", () => cy.get(CLOSE).click()],
      ["with Escape", "Travel", () => cy.get("body").type("{esc}")],
      ["by a click beside it", "Music", () => cy.get("body").click(5, 790)],
    ] as const;

    for (const [way, name, close] of WAYS) {
      it(way, () => {
        openList(CATEGORIES);
        open(CREATE_CATEGORY);
        cy.get(NAME).type(name);
        save();
        close();
        expectLeft(CATEGORIES);

        answer();
        cy.contains("tr", name).should(VISIBLE);
        expectStill(CATEGORIES);
      });
    }

    // The metrics list took the dialog's place. The row that is opened from it has it behind.
    it("and stays on the page that was opened after that", () => {
      cy.visit(NEW_METRIC);
      cy.get(NAME).type("Water");
      cy.get(UNIT).type("l");
      save();
      cy.get(CLOSE).click();
      expectLeft(METRICS);
      cy.contains("tr", "Pulse").click();
      cy.location(PATH).should("eq", metricPage);

      answer();
      expectStill(metricPage);
    });

    it("once, when its button is clicked twice", () => {
      openList(CATEGORIES);
      open(CREATE_CATEGORY);
      cy.get(CLOSE).dblclick();
      expectStill(CATEGORIES);
    });
  });

  describe("does not go back once more after a deletion", () => {
    // Only its card, on a phone, opens a metric's dialog over the list.
    it("over the list", () => {
      const name = "Gone from the list";
      addMetric(name).then((page) => {
        openList(METRICS);
        cy.viewport(390, 844);
        cy.contains("li", name).within(() => {
          cy.get('button[aria-label="More actions"]').click();
          cy.get('button[aria-label="Edit"]').click();
        });
        cy.location(PATH).should("eq", `${page}/edit`);
        pressDelete();
        cy.go("back");
        expectLeft(METRICS);

        answer();
        cy.contains("li", name).should(GONE);
        expectStill(METRICS);
        cy.location("search").should("contain", SORTED);
      });
    });

    // Closing it asks for the page again at once, and that page is gone when the backend was faster. So
    // the second one is held before the backend has it.
    for (const [way, leave, sendNow] of [
      ["Back", () => cy.go("back"), true],
      ["its button", () => cy.get(CLOSE).click(), false],
    ] as const) {
      it(`over the deleted metric's own page, which gives way to the list: left with ${way}`, () => {
        const name = `Gone after ${way}`;
        addMetric(name, { categoryId }).then((page) => {
          // From another page than the metrics list, or going back twice would lead there too.
          cy.visit(`${CATEGORIES}/${categoryId}`);
          cy.contains("tr", name).click();
          cy.location(PATH).should("eq", page);
          cy.get(EDIT_METRIC).click();
          pressDelete({ sendNow });
          leave();
          expectLeft(page);

          answer();
          cy.location(PATH).should("eq", METRICS);
          expectStill(METRICS);
          cy.contains("h1", "My Metrics").should(VISIBLE);
          cy.contains("tr", name).should(GONE);
        });
      });
    }
  });

  // The list took the place of the page that was loading.
  it("does not end what was pressed on the deleted metric's page", () => {
    addMetric("Gone before the link").then((page) => {
      cy.visit(METRICS);
      cy.contains("tr", "Gone before the link").click();
      cy.location(PATH).should("eq", page);
      cy.get(EDIT_METRIC).click();
      pressDelete();
      cy.go("back");
      expectLeft(page);
      let asked = 0;
      let show: () => void = () => {};
      const loading = new Promise<void>((resolve) => {
        show = resolve;
      });
      cy.intercept({ method: "GET", pathname: CATEGORIES, headers: { rsc: "1" } }, () => {
        asked += 1;
        return loading;
      });
      cy.get(`a[href="${CATEGORIES}"]`).filter(":visible").first().click();
      cy.wrap(null).should(() => expect(asked, "requests for Categories").to.be.greaterThan(0));

      answer();
      // eslint-disable-next-line cypress/no-unnecessary-waiting
      cy.wait(1000);
      cy.then(() => show());
      cy.contains("h1", "My Categories").should(VISIBLE);
      expectStill(CATEGORIES);
    });
  });

  it("leaves the same dialog open when it was opened again", () => {
    openList(CATEGORIES);
    open(CREATE_CATEGORY);
    cy.get(NAME).type("First");
    save();
    cy.go("back");
    expectLeft(CATEGORIES);
    open(CREATE_CATEGORY);
    cy.get(NAME).type("Second");

    answer();
    cy.contains("tr", "First").should("exist");
    // eslint-disable-next-line cypress/no-unnecessary-waiting
    cy.wait(1000);
    cy.location(PATH).should("eq", `${CATEGORIES}/new`);
    cy.get(NAME).should("have.value", "Second");
  });

  // Back leads to the sign-in page (#410), which sends a signed-in user on when it is asked for again.
  it("does not open again after signing in on the way to it", () => {
    cy.clearCookies();
    cy.visit(NEW_METRIC);
    cy.location(PATH).should("eq", "/login");
    cy.get('input[name="email"]').type(user.email);
    cy.get('input[name="password"]').type(user.password, { log: false });
    cy.get('form button[type="submit"]').click();
    cy.location(PATH).should("eq", NEW_METRIC);
    cy.get(NAME).type("On the way");
    cy.get(UNIT).type("h");
    save();
    cy.go("back");
    cy.location(PATH).should("eq", "/login");

    answer();
    expectStill("/login");
  });
});
