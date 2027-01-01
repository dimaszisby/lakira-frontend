import { DIALOG } from "../../support/dialog";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// The page under a dialog is asked for again when an answer comes that the user did not wait for. The
// form that is open by then is given its record anew. It started over, and what was typed in it was
// gone (#421, ADR-0092). Only the real router asks for the page again.
// Needs the local stack: `npm run test:e2e:stack`.
const API = "/api/proxy";
const PATH = "pathname";
const VISIBLE = "be.visible";
const GONE = "not.exist";
const FIRST_NAME = "Heart rate";
const HAS_VALUE = "have.value";
const NAME = 'input[name="name"]';
const ICON = 'input[name="icon"]';
const DESCRIPTION = 'textarea[name="description"]';
const VALUE = 'input[name="logValue"]';
const GOAL = 'input[name="goalValue"]';
const SUBMIT = `${DIALOG} button[type="submit"]`;
const ON_DASHBOARD = "Show on Dashboard";

type Created = { data: { id: string } };

describe("An edit dialog that is open when an earlier save is answered", () => {
  const user = newUser("typed-text");
  let metric = "";
  let category = "";
  let log = "";
  let release: () => void = () => {};

  const add = (path: string, body: Record<string, unknown>) =>
    cy.request<Created>("POST", `${API}${path}`, body).then(({ body: { data } }) => data.id);

  const openWith = (control: () => Cypress.Chainable) => {
    control().click();
    cy.get(DIALOG).should(VISIBLE);
  };
  const toggle = (label: string) =>
    cy
      .get(DIALOG)
      .contains("label", label)
      .invoke("attr", "for")
      .then((id) => cy.get(`[id="${id}"]`));

  /** Saves, and goes back before the backend has even got it. Then `answer` lets it go on. */
  const saveAndLeave = (page: string) => {
    let sent = 0;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    cy.intercept({ method: "PUT", url: `**${API}/**`, times: 1 }, () => {
      sent += 1;
      return held;
    }).as("first");
    cy.get(SUBMIT).click();
    cy.wrap(null).should(() => expect(sent, "changes sent").to.equal(1));
    cy.go("back");
    cy.get(DIALOG).should(GONE);
    cy.location(PATH).should("eq", page);
  };
  const answer = () => {
    cy.then(() => release());
    cy.wait("@first");
  };
  const save = (page: string) => {
    cy.get(SUBMIT).should("be.enabled").click();
    cy.get(DIALOG).should(GONE);
    cy.location(PATH).should("eq", page);
  };

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);
    add("/metric-categories", { name: "Health", color: "#E897A3", icon: "x" }).then((id) => {
      category = `/metric-categories/${id}`;
    });
    add("/metrics", { name: "Pulse", defaultUnit: "bpm", isPublic: false }).then((metricId) => {
      metric = `/metrics/${metricId}`;
      add("/metric-logs", {
        metricId,
        type: "manual",
        logValue: 61,
        loggedAt: new Date().toISOString(),
      }).then((id) => {
        log = `${metric}/logs/${id}`;
      });
    });
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(1280, 800);
  });

  it("keeps the text of a metric, and the cursor in it", () => {
    const open = () => openWith(() => cy.get('button[aria-label="Edit Metric"]'));
    cy.visit(metric);
    open();
    cy.get(NAME).clear().type(FIRST_NAME);
    saveAndLeave(metric);
    open();
    cy.get(DESCRIPTION).type("At rst{leftArrow}{leftArrow}");

    answer();
    cy.get(NAME).should(HAS_VALUE, FIRST_NAME);
    cy.focused()
      .should("have.attr", "name", "description")
      .and(($field) => {
        expect(($field[0] as HTMLTextAreaElement).selectionStart, "the cursor").to.equal(4);
      });
    cy.get(DESCRIPTION).should(HAS_VALUE, "At rst");

    save(metric);
    cy.contains("h1", FIRST_NAME).should(VISIBLE);
    cy.contains("main", "At rst").should(VISIBLE);
  });

  it("keeps the text of a category", () => {
    const open = () => openWith(() => cy.get('button[aria-label="Edit Category"]'));
    cy.visit(category);
    open();
    cy.get(ICON).clear().type("y");
    saveAndLeave(category);
    open();
    cy.get(NAME).clear().type("Sport");

    answer();
    cy.get(ICON).should(HAS_VALUE, "y");
    cy.get(NAME).should(HAS_VALUE, "Sport");

    save(category);
    cy.contains("h1", "Sport").should(VISIBLE);
    open();
    cy.get(ICON).should(HAS_VALUE, "y");
  });

  // Both changes are to the same field here. The one the user is typing stays.
  it("keeps the value of a log", () => {
    const logs = `${metric}/logs`;
    cy.visit(logs);
    openWith(() => cy.contains("tr", "61"));
    cy.location(PATH).should("eq", log);
    cy.get(VALUE).clear().type("72");
    saveAndLeave(logs);
    openWith(() => cy.contains("tr", "61"));
    cy.get(VALUE).clear().type("83");

    // No other field shows that the form has its record again, so this waits for the page itself.
    cy.intercept({ method: "GET", pathname: log, headers: { rsc: "1" } }).as("pageAgain");
    answer();
    cy.wait("@pageAgain");
    cy.contains("tr", "72").should("exist");
    // eslint-disable-next-line cypress/no-unnecessary-waiting
    cy.wait(1000);
    cy.get(VALUE).should(HAS_VALUE, "83");

    save(logs);
    cy.contains("tr", "83").should(VISIBLE);
  });

  it("keeps a goal that was just turned on in the settings", () => {
    const settings = `${metric}/settings`;
    const open = () => openWith(() => cy.get('button[aria-label="Edit Metric Settings"]'));
    cy.visit(settings);
    open();
    toggle(ON_DASHBOARD).should("have.attr", "aria-checked", "true").click();
    saveAndLeave(settings);
    open();
    toggle("Goal Enabled").click();
    cy.get(GOAL).type("60");

    answer();
    toggle(ON_DASHBOARD).should("have.attr", "aria-checked", "false");
    cy.get(GOAL).should(HAS_VALUE, "60");

    save(settings);
    cy.contains(ON_DASHBOARD).parent().should("contain.text", "False");
    cy.contains("main", "60").should("exist");
    cy.contains("main", /incremental/i).should("exist");
  });
});
