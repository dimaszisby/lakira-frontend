import { pressWhenReady } from "../../support/late-answer";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// Metrics and Categories have a box around them from 1024 px up. JavaScript chose it, so a window that
// crossed that width built the whole list again: an open card closed, and the search field lost the
// cursor (#434). Only a browser has a width. Needs the local stack: `npm run test:e2e:stack`.
const METRICS = "/metrics";
const CATEGORIES = "/metric-categories";
const METRIC_NAME = "Pulse";
const HEIGHT = 800;
const WIDE = 1100;
const NARROW = 900;
const LG = 1024;
const SEARCH = 'main input[type="search"]';
const BOX = ".card-from-lg";

describe("A list when the window crosses 1024 px", () => {
  const user = newUser("across-widths");
  let metricPage = "";

  /** Goes on once the page itself has been told. Before that, a list that is built again is still there. */
  const resizeTo = (width: number) => {
    let isTold = false;
    cy.window().then((win) => {
      win
        .matchMedia(`(min-width: ${LG}px)`)
        .addEventListener("change", () => (isTold = true), { once: true });
    });
    cy.viewport(width, HEIGHT);
    cy.wrap(null).should(() => expect(isTold, `told of ${width} px`).to.equal(true));
  };

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);
    cy.request<{ data: { id: string } }>("POST", "/api/proxy/metrics", {
      name: METRIC_NAME,
      defaultUnit: "bpm",
      isPublic: false,
    }).then(({ body }) => {
      metricPage = `${METRICS}/${body.data.id}`;
    });
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(WIDE, HEIGHT);
  });

  // In infinite mode Metrics shows cards at every width. Categories has none this wide.
  it("keeps an open card open", () => {
    const card = () => cy.contains("main li", METRIC_NAME).find(".swipe-card");
    cy.visit(`${METRICS}?mode=scroll`);
    card().find('button[aria-label="More actions"]').click();

    for (const width of [NARROW, WIDE]) {
      resizeTo(width);
      card().should("have.attr", "data-open", "true");
    }
    card().find('button[aria-label="Edit"]').click();
    cy.location("pathname").should("eq", `${metricPage}/edit`);
  });

  for (const [name, list] of [
    ["Metrics", METRICS],
    ["Categories", CATEGORIES],
  ] as const) {
    it(`keeps the cursor in the search field of ${name}`, () => {
      cy.visit(list);
      pressWhenReady(() => cy.get(SEARCH));
      cy.get(SEARCH).type("Pu");
      cy.location("search").should("contain", "q=Pu");

      resizeTo(NARROW);
      cy.focused().should("have.attr", "type", "search").type("ls");
      resizeTo(WIDE);
      cy.focused().should("have.attr", "type", "search").type("e");
      cy.get(SEARCH).should("have.value", METRIC_NAME);
    });

    it(`has a box around ${name} from ${LG} px only`, () => {
      const expectBox = (width: number, [border, padding]: [string, string]) => {
        cy.viewport(width, HEIGHT);
        cy.get(BOX)
          .should("have.css", "border-top-width", border)
          .and("have.css", "padding-top", padding);
      };
      cy.visit(list);
      expectBox(LG, ["1px", "20px"]);
      expectBox(LG - 1, ["0px", "0px"]);
    });
  }
});
