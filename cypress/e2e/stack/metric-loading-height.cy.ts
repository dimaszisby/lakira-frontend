import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// The placeholder of a metric's page is no taller than what replaces it. Until #351 it was 656 px and
// the Overview 425 px, so the page shrank as it finished loading. Scrolled down, it then moved the
// tabs from under the pointer: 6 of 96 clicks on a tab missed it on a busy machine, because Cypress
// scrolls a tab to the top of the window before it presses.
// This compares the heights and not the clicks, which went wrong only by chance.
// jsdom does no layout, so the unit tests cannot measure it.
// Needs the local stack: `npm run test:e2e:stack`.
const THEME = "light";
const VISIBLE = "be.visible";
const TABS_NAV = 'nav[aria-label="Metric tabs"]';
const LOGS = "/api/proxy/metric-logs";
const HOLD_MS = 2_000;
const VIEWPORTS = [
  [390, 844],
  [1280, 720],
] as const;

type Created = { data: { id: string } };

/** What is under the tabs: the placeholder first, then the tab's page. */
const underTheTabs = () => cy.get(TABS_NAV).parent().next("section");

const shouldBeAtLeast = (height: number) =>
  underTheTabs().invoke("outerHeight").should("be.at.least", height);

/** Holds a tab's page back. Its placeholder is prepared in advance, so that a click shows it at once. */
const holdPage = (pathname: string) => {
  cy.intercept({ method: "GET", pathname }, (req) => {
    // Two requests prepare a tab. The first, for the route's shape, also has this header.
    if (!req.headers.rsc || req.headers["next-router-segment-prefetch"]) return;
    if (req.headers["next-router-prefetch"]) {
      req.alias = "prepared";
      return;
    }
    req.on("response", (res) => {
      res.setDelay(HOLD_MS);
    });
  });
};

const openTab = (tab: string, path: string) => {
  cy.wait("@prepared");
  cy.contains(`${TABS_NAV} a`, tab).click();
  cy.location("pathname").should("eq", path);
  underTheTabs().find(".skeleton").should(VISIBLE);
  underTheTabs().find("h2").should("not.exist");
};

describe("A metric's page while it loads", () => {
  const user = newUser("loading");
  let metric = "";

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);

    cy.request<Created>("POST", "/api/proxy/metrics", {
      name: "Glasses of water",
      defaultUnit: "glasses",
      isPublic: false,
    }).then(({ body }) => {
      metric = `/metrics/${body.data.id}`;
      cy.request("POST", LOGS, {
        metricId: body.data.id,
        type: "manual",
        logValue: 6,
        loggedAt: new Date().toISOString(),
      });
    });
  });

  beforeEach(() => {
    signInSession(user);
  });

  const PAGES = [
    { tab: "Overview", path: "", heading: "Visualization" },
    { tab: "Settings", path: "/settings", heading: "Settings" },
  ] as const;

  for (const [width, height] of VIEWPORTS) {
    for (const { tab, path, heading } of PAGES) {
      it(`does not shrink when ${tab} replaces the placeholder at ${width} px`, () => {
        cy.viewport(width, height);
        holdPage(`${metric}${path}`);
        cy.visitInTheme(`${metric}/logs`, THEME);

        openTab(tab, `${metric}${path}`);
        underTheTabs()
          .invoke("outerHeight")
          .then((placeholder) => {
            underTheTabs().contains("h2", heading).should(VISIBLE);
            shouldBeAtLeast(Number(placeholder));
          });
      });
    }

    // Two placeholders, one after the other: the tab's, and then the list's own (#375).
    it(`does not shrink on the way to a single log at ${width} px`, () => {
      cy.viewport(width, height);
      holdPage(`${metric}/logs`);
      cy.intercept({ method: "GET", pathname: LOGS }, (req) => {
        req.on("response", (res) => {
          res.setDelay(HOLD_MS);
        });
      });
      cy.visitInTheme(metric, THEME);

      openTab("Logs", `${metric}/logs`);
      underTheTabs()
        .invoke("outerHeight")
        .then((placeholder) => {
          underTheTabs().contains("h2", "Logs").should(VISIBLE);
          underTheTabs().find(".skeleton").should(VISIBLE);
          shouldBeAtLeast(Number(placeholder));
        });
      underTheTabs()
        .invoke("outerHeight")
        .then((loading) => {
          underTheTabs().find('nav[aria-label="Pagination"]').should(VISIBLE);
          underTheTabs().find(".skeleton").should("not.exist");
          shouldBeAtLeast(Number(loading));
        });
    });
  }
});
