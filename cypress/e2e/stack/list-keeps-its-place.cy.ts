import { CATEGORY_DEFAULTS } from "../../../src/features/metric-categories/constants";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// A list keeps its height until the answer is in (#395, ADR-0083). The grey rows are shorter than the
// message that they replace, so a page scrolled to its end got shorter and moved: from 421 to 183 px
// on "Try again" on a category's page.
// That grey rows are short on a first load is right, and is in `list-loading-height.cy.ts` (#375).
// jsdom does no layout, so the unit tests cannot measure it.
// Needs the local stack: `npm run test:e2e:stack`.
const THEME = "light";
const METRICS = "/api/proxy/metrics";
const CATEGORIES = "/api/proxy/metric-categories";
const LOGS = "/api/proxy/metric-logs";
const GREY_ROWS = "main .skeleton";
const SEARCH = 'main input[placeholder^="Search"]';
const HOLD_MS = 1_000;
// A narrow phone, where the message is tallest, and a low window, so that every page scrolls.
const WIDTH = 320;
const WINDOW_HEIGHT = 400;

type Created = { data: { id: string } };
type Place = { scroll: number; height: number };

const placeOf = (win: Window): Place => ({
  scroll: Math.round(win.scrollY),
  height: win.document.documentElement.scrollHeight,
});

const scrollToTheEnd = () => {
  cy.scrollTo("bottom");
  return cy.window().then((win) => {
    const place = placeOf(win);
    // A page that fits in the window cannot move, and would prove nothing.
    expect(place.scroll, "how far the page is scrolled").to.be.greaterThan(0);
    return place;
  });
};

/** Read once and not retried: the page also came back to its place, when the answer was in. */
const expectSamePlaceWhileLoading = (before: Place) => {
  cy.get(GREY_ROWS).should("be.visible");
  cy.window().then((win) => {
    expect(win.document.querySelector(GREY_ROWS), "grey rows").to.not.equal(null);
    expect(placeOf(win)).to.deep.equal(before);
  });
};

describe("A list that is asked again", () => {
  const user = newUser("list-place");
  let category = "";
  let logs = "";

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);

    cy.request<Created>("POST", CATEGORIES, {
      name: "Health",
      color: CATEGORY_DEFAULTS.color,
      icon: CATEGORY_DEFAULTS.icon,
    }).then(({ body: { data } }) => {
      category = `/metric-categories/${data.id}`;
      for (const name of ["Weight", "Sleep", "Steps"]) {
        cy.request<Created>("POST", METRICS, {
          name,
          defaultUnit: "kg",
          isPublic: false,
          categoryId: data.id,
        }).then(({ body: metric }) => {
          logs = `/metrics/${metric.data.id}/logs`;
        });
      }
    });
  });

  beforeEach(() => {
    signInSession(user);
    cy.viewport(WIDTH, WINDOW_HEIGHT);
  });

  /** Holds each answer back, and refuses until the returned function is called. */
  const holdAnswers = (pathname: string, { refuses = false } = {}) => {
    let isRefusing = refuses;
    cy.intercept({ method: "GET", pathname }, (req) => {
      if (isRefusing) {
        req.reply(400, { status: "fail", message: "Not now" });
        return;
      }
      req.on("response", (res) => {
        res.setDelay(HOLD_MS);
      });
    });
    return () => {
      isRefusing = false;
    };
  };

  /** The field has the focus before the page is scrolled, since taking the focus scrolls to it. */
  const searchFromTheEnd = (text: string) => {
    cy.get(SEARCH).focus();
    return scrollToTheEnd().then((before) => {
      cy.get(SEARCH).type(text, { scrollBehavior: false, force: true });
      return cy.wrap(before);
    });
  };

  const LISTS = [
    { label: "metrics", path: () => "/metrics", request: METRICS },
    { label: "categories", path: () => "/metric-categories", request: CATEGORIES },
    { label: "a category's metrics", path: () => category, request: METRICS },
    { label: "logs", path: () => logs, request: LOGS },
  ] as const;

  for (const { label, path, request } of LISTS) {
    it(`does not move when it is tried again: ${label}`, () => {
      const allow = holdAnswers(request, { refuses: true });
      cy.visitInTheme(path(), THEME);
      cy.contains("main button", "Try again").should("be.visible");

      scrollToTheEnd().then((before) => {
        allow();
        cy.contains("main button", "Try again").click({ scrollBehavior: false });
        expectSamePlaceWhileLoading(before);
      });
    });

    it(`does not move on another search after one that found nothing: ${label}`, () => {
      holdAnswers(request);
      // Nothing holds a 9: a log's search is by its value, and there are no logs.
      cy.visitInTheme(`${path()}?q=99`, THEME);
      cy.contains("main h2", /^No .* found$/).should("exist");

      searchFromTheEnd("9").then((before) => {
        expectSamePlaceWhileLoading(before);
        // The same message again, so the same place.
        cy.contains("main p", "999").should("exist");
        cy.window().then(placeOf).should("deep.equal", before);
      });
    });
  }

  // In this mode the rows of the last search do not stay while the next one loads.
  it("does not move on another search over a list that has rows", () => {
    holdAnswers(METRICS);
    cy.visitInTheme("/metrics?mode=scroll", THEME);
    cy.contains("main li", "Weight").should("exist");

    searchFromTheEnd("e").then((before) => {
      expectSamePlaceWhileLoading(before);
    });
  });
});
