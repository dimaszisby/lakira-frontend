import { CATEGORY_DEFAULTS } from "../../../src/features/metric-categories/constants";
import { THEMES } from "../../support/a11y";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// The signed-in pages again, this time with something on them: a dashboard card (category chip,
// chart and its summary, stats row) and a row in the metrics list, in its mobile variant and its
// desktop table. `app-pages.a11y.cy.ts` uses a new account, so it only ever sees empty states,
// and the 2026-10-10 audit noted that nothing ran axe on a dashboard with cards or a list with
// rows. Debt register row F-33.
// The metric's own pages are checked with data by `metric-to-dashboard.cy.ts`.
//
// A second metric has only an old log, so the dashboard also shows its notice about the last period
// with logs. Its box stays light in both themes, and its text was light too in the dark one (#348).
// Needs the local stack: `npm run test:e2e:stack`.
//
// The category takes the form's defaults, so its chip is what a user who never picks a colour
// sees. Everything is created through the proxy, as in `chart-summary.cy.ts`.
const STAMP = Date.now();
const CATEGORY_NAME = `Hydration ${STAMP}`;
const METRIC_NAME = `Glasses of water ${STAMP}`;
const OLD_METRIC_NAME = `Long runs ${STAMP}`;
const OLD_LOGS_NOTICE = "no logs in the selected range, so its card shows";
const LOGS = "/api/proxy/metric-logs";
const DAY_MS = 24 * 60 * 60 * 1000;
// Well outside the dashboard's default range of thirty days.
const OLD_LOG_AGE_MS = 90 * DAY_MS;
const HEIGHT = 800;

// Either side of 1024 px, where both lists switch from the mobile variant to the desktop table.
const WIDTHS = [1000, 1280] as const;

// What must be on the page before axe runs, so a pass cannot come from an empty state.
//
// Every combination runs. The metrics table in the dark theme was left out while the category
// chip's text was 4.11:1 on its tint (F-56); the chip is an opaque tint on a fixed base since
// ADR-0040.
//
// The categories list was left out too while the backend answered every repeat of its list query
// with a 500 (F-57, fixed by backend #188). Its four visits here, each needing the row, now show
// that a repeat renders.
const PAGES: readonly { path: string; label: string; shows: readonly string[] }[] = [
  {
    path: "/dashboard",
    label: "dashboard with cards and the notice about old logs",
    shows: [METRIC_NAME, OLD_METRIC_NAME, OLD_LOGS_NOTICE],
  },
  { path: "/metrics", label: "metrics list with a row", shows: [METRIC_NAME] },
  { path: "/metric-categories", label: "categories list with a row", shows: [CATEGORY_NAME] },
];

type Created = { data: { id: string } };

describe("Signed-in pages with data meet WCAG 2.1 A and AA", () => {
  const user = newUser("data");

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);

    const now = Date.now();
    cy.request<Created>("POST", "/api/proxy/metric-categories", {
      name: CATEGORY_NAME,
      color: CATEGORY_DEFAULTS.color,
      icon: CATEGORY_DEFAULTS.icon,
    })
      .then(({ body }) =>
        cy.request<Created>("POST", "/api/proxy/metrics", {
          name: METRIC_NAME,
          defaultUnit: "glasses",
          categoryId: body.data.id,
          isPublic: false,
        }),
      )
      .then(({ body }) => {
        const metricId = body.data.id;
        cy.request("POST", LOGS, {
          metricId,
          type: "manual",
          logValue: 6,
          loggedAt: new Date(now - DAY_MS).toISOString(),
        });
        cy.request("POST", LOGS, {
          metricId,
          type: "manual",
          logValue: 8,
          loggedAt: new Date(now).toISOString(),
        });
      });

    cy.request<Created>("POST", "/api/proxy/metrics", {
      name: OLD_METRIC_NAME,
      defaultUnit: "km",
      isPublic: false,
    }).then(({ body }) => {
      cy.request("POST", LOGS, {
        metricId: body.data.id,
        type: "manual",
        logValue: 12,
        loggedAt: new Date(now - OLD_LOG_AGE_MS).toISOString(),
      });
    });
  });

  beforeEach(() => {
    signInSession(user);
  });

  // Not an axe check, but this seed is the only one in the suite with a known number of logs. The
  // list answered `logCount: 0` for this metric until backend #275 (#170).
  it("shows the metric's two logs in the metrics table", () => {
    cy.viewport(1280, HEIGHT);
    cy.visit("/metrics");
    cy.get('[aria-label="Metrics table"]').within(() => {
      cy.contains("th", "Logs").then(($th) => {
        cy.contains("tr", METRIC_NAME)
          .find("td")
          .eq($th.index())
          .should(($td) => expect($td.text().trim()).to.eq("2"));
      });
    });
  });

  for (const width of WIDTHS) {
    for (const theme of THEMES) {
      for (const { path, label, shows } of PAGES) {
        it(`has no violations on the ${label} at ${width} px in the ${theme} theme`, () => {
          cy.viewport(width, HEIGHT);
          cy.visitInTheme(path, theme);
          for (const text of shows) cy.contains(text).should("be.visible");
          cy.checkPageA11y(`${label}, ${width} px (${theme})`);
        });
      }
    }
  }
});
