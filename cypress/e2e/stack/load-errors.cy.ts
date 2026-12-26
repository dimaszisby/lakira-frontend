import { THEME_STORAGE_KEY } from "../../../src/constants/app";
import { CATEGORY_DEFAULTS } from "../../../src/features/metric-categories/constants";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// Lists, the chart, the dashboard and the category picker when their request fails. Each used to
// say that there was nothing, to a user whose data was all there (#343). So this user has some, the
// browser's requests for it are refused, and then they work again.
// The rules for each list are in `src/app/(app)/__tests__/list-load-errors.int.test.tsx`; this is
// the built app, its real retries and its colours. Needs the local stack: `npm run test:e2e:stack`.
const STAMP = Date.now();
const CATEGORY_NAME = `Health ${STAMP}`;
const METRIC_NAMES = [`Weight ${STAMP}`, `Sleep ${STAMP}`] as const;
const METRICS = "/api/proxy/metrics";
const CATEGORIES = "/api/proxy/metric-categories";
const LOGS = "/api/proxy/metric-logs";
const LOG_VALUE = "74.25";
const TRY_AGAIN = "Try again";
const VISIBLE = "be.visible";
// The app tries a request again for up to 15 seconds before it gives up.
const GIVES_UP = { timeout: 25_000 };

type Created = { data: { id: string } };
type Place = {
  label: string;
  path: () => string;
  /** The request that fails. A `*` after `?` keeps a list apart from its own details. */
  request: string;
  /** 503 is what a backend that is down answers, and the app retries it. A 400 is not worth it. */
  status: 400 | 503;
  title: string;
  shows: () => Cypress.Chainable;
};

describe("When something cannot be loaded", () => {
  const user = newUser("load-errors");
  let categoryId = "";
  let metricId = "";

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);

    cy.request<Created>("POST", CATEGORIES, {
      name: CATEGORY_NAME,
      color: CATEGORY_DEFAULTS.color,
      icon: CATEGORY_DEFAULTS.icon,
    }).then(({ body }) => {
      categoryId = body.data.id;
      for (const name of METRIC_NAMES) {
        cy.request<Created>("POST", METRICS, {
          name,
          defaultUnit: "kg",
          categoryId,
          isPublic: false,
        }).then(({ body: metric }) => {
          metricId = metric.data.id;
          cy.request("POST", LOGS, {
            metricId,
            type: "manual",
            logValue: Number(LOG_VALUE),
            loggedAt: new Date().toISOString(),
          });
        });
      }
    });
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(1280, 800);
  });

  /** Refuses matching requests until the returned function is called. */
  const refuse = (url: string, status: number): (() => void) => {
    let refuses = true;
    cy.intercept("GET", url, (req) => {
      if (refuses) req.reply(status, { status: "error", message: "Not now" });
    });
    return () => {
      refuses = false;
    };
  };

  const PLACES: readonly Place[] = [
    {
      label: "metrics list",
      path: () => "/metrics?mode=pages",
      request: `${METRICS}?*`,
      status: 503,
      title: "Your metrics couldn't be loaded",
      shows: () => cy.contains("tr", METRIC_NAMES[0]),
    },
    {
      label: "categories list",
      path: () => "/metric-categories?mode=pages",
      request: `${CATEGORIES}?*`,
      status: 400,
      title: "Your categories couldn't be loaded",
      shows: () => cy.contains("tr", CATEGORY_NAME),
    },
    {
      label: "category's metrics",
      path: () => `/metric-categories/${categoryId}?mode=pages`,
      request: `${METRICS}?*`,
      status: 400,
      title: "This category's metrics couldn't be loaded",
      shows: () => cy.contains("tr", METRIC_NAMES[0]),
    },
    {
      label: "metric's logs",
      path: () => `/metrics/${metricId}/logs`,
      request: `${LOGS}?*`,
      status: 400,
      title: "This metric's logs couldn't be loaded",
      shows: () => cy.contains("tr", LOG_VALUE),
    },
    {
      label: "metric's chart",
      path: () => `/metrics/${metricId}`,
      request: "/api/proxy/analytics/**",
      status: 400,
      title: "This chart couldn't be loaded",
      shows: () => cy.get("main canvas"),
    },
    {
      label: "dashboard",
      path: () => "/dashboard",
      request: "/api/proxy/analytics/dashboard*",
      status: 400,
      title: "Your dashboard couldn't be loaded",
      shows: () => cy.contains("main", METRIC_NAMES[0]),
    },
  ];

  for (const { label, path, request, status, title, shows } of PLACES) {
    it(`says so on the ${label}, in both themes, and recovers`, () => {
      const allow = refuse(request, status);
      cy.visitInTheme(path(), "light");

      cy.contains("main [role=alert]", title, GIVES_UP).should(VISIBLE);
      cy.get("main")
        .invoke("text")
        .should("not.match", /no (metrics|categories|logs|visualization|data)\b/i);
      cy.checkPageA11y(`${label} that failed to load (light)`);

      // In place: another visit would wait for every retry again.
      cy.window().then((win) =>
        win.dispatchEvent(
          new StorageEvent("storage", { key: THEME_STORAGE_KEY, newValue: "dark" }),
        ),
      );
      cy.get("html").should("have.attr", "data-theme", "dark");
      // Colours fade from one theme to the other, and axe would measure one halfway.
      cy.document().should((doc) => expect(doc.getAnimations()).to.have.length(0));
      cy.checkPageA11y(`${label} that failed to load (dark)`);

      cy.then(allow);
      cy.contains("main button", TRY_AGAIN).click();
      shows().should(VISIBLE);
      cy.get("main section[role=alert]").should("not.exist");
    });
  }

  it("keeps the rows when loading more fails", () => {
    cy.visit("/metrics?mode=scroll&limit=1");
    cy.contains("button", "Load more").should(VISIBLE);
    const allow = refuse(`${METRICS}?*`, 400);

    cy.contains("button", "Load more").click();
    cy.contains("main [role=alert]", "Couldn't load more. Try again.").should(VISIBLE);
    cy.contains(METRIC_NAMES[1]).should(VISIBLE);

    cy.then(allow);
    cy.contains("button", "Load more").click();
    cy.contains(METRIC_NAMES[0]).should(VISIBLE);
    cy.contains("Couldn't load more").should("not.exist");
  });

  it("says so in the category picker, which can try again", () => {
    const allow = refuse(`${CATEGORIES}?*`, 400);
    cy.visit("/metrics/new");

    cy.get("input[role=combobox]").last().click();
    cy.contains("[role=alert]", "Categories couldn't be loaded.", GIVES_UP).should(VISIBLE);
    cy.contains("No categories found").should("not.exist");
    cy.checkPageA11y("new metric, category picker open and refused");

    cy.then(allow);
    cy.contains("[role=option]", TRY_AGAIN).click();
    cy.contains("[role=option]", CATEGORY_NAME).should(VISIBLE);
    cy.checkPageA11y("new metric, category picker open");
  });
});
