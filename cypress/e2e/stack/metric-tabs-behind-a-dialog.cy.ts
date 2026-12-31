import { DIALOG } from "../../support/dialog";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// A metric's page stays on screen behind a dialog that has an address of its own, and its tab stays
// marked. Until 2026-12-31 the tabs went by the address in the bar, so none was marked while "Edit
// Metric" was open, and the row of tabs got 3 px shorter (#415, ADR-0084). What a page is given while
// a dialog is over it is the router's decision, so only a browser shows it.
// Needs the local stack: `npm run test:e2e:stack`.
const TABS_NAV = 'nav[aria-label="Metric tabs"]';
const MARKED = `${TABS_NAV} a[aria-current="page"]`;
const CLOSE = `${DIALOG} button[aria-label="Close modal"]`;
const PATH = "pathname";
const VISIBLE = "be.visible";
const GONE = "not.exist";
const WIDTHS = [1280, 390] as const;

type Created = { data: { id: string } };

describe("The tabs of a metric behind a dialog", () => {
  const user = newUser("metric-tabs");
  let metric = "";

  const TABS = [
    { tab: "Overview", path: () => metric },
    { tab: "Logs", path: () => `${metric}/logs` },
    { tab: "Settings", path: () => `${metric}/settings` },
  ];

  const shouldMark = (tab: string) => {
    cy.get(MARKED).should("have.length", 1).and("have.text", tab);
  };

  /** Where the row of tabs starts and ends on the page, however far the page is scrolled. */
  const placeOf = ($nav: JQuery) => {
    const { top, bottom } = $nav[0].getBoundingClientRect();
    const page = $nav.closest("main")[0].getBoundingClientRect().top;
    return { top: top - page, bottom: bottom - page };
  };

  const shouldNotMove = (change: () => void) => {
    cy.get(TABS_NAV).then(($nav) => {
      const before = placeOf($nav);
      change();
      cy.get(TABS_NAV).should(($after) => expect(placeOf($after)).to.deep.equal(before));
    });
  };

  const close = () => {
    cy.get(CLOSE).click();
    cy.get(DIALOG).should(GONE);
  };

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);
    cy.request<Created>("POST", "/api/proxy/metrics", {
      name: "Pulse",
      defaultUnit: "bpm",
      isPublic: false,
    }).then(({ body }) => {
      metric = `/metrics/${body.data.id}`;
    });
  });

  beforeEach(() => signInSession(user));

  for (const width of WIDTHS) {
    for (const { tab, path } of TABS) {
      it(`keeps ${tab} marked while "Edit Metric" is open, at ${width} px`, () => {
        cy.viewport(width, 800);
        cy.visit(path());
        shouldMark(tab);

        shouldNotMove(() => {
          cy.get('button[aria-label="Edit Metric"]').click();
          cy.get(DIALOG).should(VISIBLE);
          cy.location(PATH).should("eq", `${metric}/edit`);
          shouldMark(tab);
        });
        shouldNotMove(close);
        cy.location(PATH).should("eq", path());
        shouldMark(tab);
      });
    }
  }

  // No tab's page is behind it then. Closing it leads to the Overview (ADR-0082).
  it('marks Overview when "Edit Metric" is opened by its address', () => {
    cy.visit(`${metric}/edit`);
    cy.get(DIALOG).should(VISIBLE);
    shouldMark("Overview");

    shouldNotMove(close);
    cy.location(PATH).should("eq", metric);
    shouldMark("Overview");
  });

  it("keeps a tab marked while its own dialog is open", () => {
    cy.visit(`${metric}/logs`);
    cy.contains("main button", "Add Logs").click();
    cy.get(DIALOG).should(VISIBLE);
    cy.location(PATH).should("eq", `${metric}/logs/new`);
    shouldMark("Logs");
    close();

    cy.contains(`${TABS_NAV} a`, "Settings").click();
    shouldMark("Settings");
    cy.get('button[aria-label="Edit Metric Settings"]').click();
    cy.get(DIALOG).should(VISIBLE);
    cy.location(PATH).should("eq", `${metric}/settings/edit`);
    shouldMark("Settings");
  });
});
