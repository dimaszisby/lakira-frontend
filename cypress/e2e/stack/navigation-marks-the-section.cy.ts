import { DIALOG } from "../../support/dialog";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// The navigation marks the part of the app the user is in, also behind a dialog and on a page below
// a list. Until 2027-01-01 the sidebar marked an entry only on that entry's own address (#444).
// Needs the local stack: `npm run test:e2e:stack`.
const CLOSE = `${DIALOG} button[aria-label="Close modal"]`;
const VISIBLE = "be.visible";

const BARS = [
  { name: "the sidebar", width: 1280, nav: 'nav[aria-label="Primary sidebar navigation"]' },
  { name: "the bottom bar", width: 390, nav: 'nav[aria-label="Primary navigation"]' },
] as const;

const SECTIONS = [
  {
    entry: "Metrics",
    list: "/metrics",
    record: "Pulse",
    create: "Create Metric",
    edit: "Edit Metric",
  },
  {
    entry: "Category",
    list: "/metric-categories",
    record: "Health",
    create: "Create Category",
    edit: "Edit Category",
  },
] as const;

describe("The navigation marks the part of the app the user is in", () => {
  const user = newUser("nav-marks");

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);
    cy.request("POST", "/api/proxy/metric-categories", {
      name: "Health",
      color: "#E897A3",
      icon: "x",
    });
    cy.request("POST", "/api/proxy/metrics", {
      name: "Pulse",
      defaultUnit: "bpm",
      isPublic: false,
    });
  });

  beforeEach(() => signInSession(user));

  for (const { name, width, nav } of BARS) {
    for (const { entry, list, record, create, edit } of SECTIONS) {
      it(`keeps ${entry} marked in ${name}`, () => {
        const shouldMark = () => {
          cy.get(`${nav} a[aria-current="page"]`).should("have.length", 1).and("have.text", entry);
        };
        const shouldMarkBehind = (button: string, address: RegExp) => {
          cy.get(`main button[aria-label="${button}"]`).click();
          cy.get(DIALOG).should(VISIBLE);
          cy.location("pathname").should("match", address);
          shouldMark();
          cy.get(CLOSE).click();
          cy.get(DIALOG).should("not.exist");
          shouldMark();
        };

        cy.viewport(width, 800);
        cy.visit(list);
        cy.get(nav).should(VISIBLE);
        shouldMark();
        shouldMarkBehind(create, /\/new$/);

        cy.get(`main [aria-label^="Open "][aria-label$=" ${record}"]`).filter(":visible").click();
        cy.location("pathname").should("match", new RegExp(`^${list}/[^/]+$`));
        shouldMark();
        shouldMarkBehind(edit, /\/edit$/);
      });
    }
  }
});
