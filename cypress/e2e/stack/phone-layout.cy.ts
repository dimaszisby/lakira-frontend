import { CATEGORY_DEFAULTS } from "../../../src/features/metric-categories/constants";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// On a phone every signed-in page keeps a margin at both sides and shows all of its content. Until
// 2026-12-24 `<main>` had no padding below 640 px, so cards touched the screen (#328), and a
// metric's page kept its landscape width after the phone was turned (#333). `<main>` hides what
// sticks out at its side, so a row that is too wide is cut off with nothing to scroll to: this
// measures every element instead of looking for a scrollbar.
// jsdom does no layout, so the unit tests cannot measure any of it.
// Needs the local stack: `npm run test:e2e:stack`.
const THEME = "light";
const VISIBLE = "be.visible";
const MARGIN = 16;
const HEIGHT = 780;
// A narrow phone, and the narrowest screen WCAG 2.1 asks a page to fit (1.4.10, Reflow).
// On Linux, so in CI, the scrollbar takes 15 px of these: a row can pass on macOS and fail there.
const WIDTHS = [360, 320] as const;
const PORTRAIT = [390, 844] as const;
const LANDSCAPE = [844, 390] as const;

const STAMP = Date.now();
const METRIC_NAME = `Resting heart rate ${STAMP}`;
const CATEGORY_NAME = `Health and daily routine ${STAMP}`;
const LOGS = "/api/proxy/metric-logs";
// With a decimal point, so that the clock in the names above can never hold it (#350).
const OLDEST_VALUE = 66.5;
const DAY_MS = 24 * 60 * 60 * 1000;
const CHART = '[role="img"][aria-label^="Metric chart for"] canvas';

type Created = { data: { id: string } };

/**
 * Inside a box that scrolls sideways, such as the row of sort chips, where reaching past the edge is
 * meant. A box that only clips does not count: what it hides cannot be reached.
 */
const isInScroller = (element: Element, main: Element): boolean => {
  for (let box = element.parentElement; box && box !== main; box = box.parentElement) {
    if (["auto", "scroll"].includes(getComputedStyle(box).overflowX)) return true;
  }
  return false;
};

/** What comes closer to a side of the screen than the margin, for a failure message that says so. */
const tooClose = (main: HTMLElement): string[] => {
  const screen = main.ownerDocument.documentElement.clientWidth;
  return [...main.querySelectorAll("*")].flatMap((element) => {
    const { left, right, width, height } = element.getBoundingClientRect();
    // Screen-reader text is a 1 px box, and an icon's shapes are its own business.
    if (width <= 1 || height <= 1 || element.parentElement?.closest("svg")) return [];
    if (left >= MARGIN - 0.5 && right <= screen - MARGIN + 0.5) return [];
    if (isInScroller(element, main)) return [];
    const name = element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 30);
    return [`${element.tagName.toLowerCase()} "${name}" from ${left} to ${right} of ${screen}`];
  });
};

/** The bottom bar's labels that are cut off or run into the one before them. */
const badTabs = (nav: HTMLElement): string[] => {
  const screen = nav.ownerDocument.documentElement.clientWidth;
  let previousRight = 0;
  return [...nav.querySelectorAll("a span")].flatMap((label) => {
    const { left, right } = label.getBoundingClientRect();
    const isBad = left < previousRight || right > screen;
    previousRight = right;
    return isBad ? [`"${label.textContent}" from ${left} to ${right} of ${screen}`] : [];
  });
};

const shouldKeepTheMargin = () =>
  cy.get("main").should(($main) => {
    // Joined, because the message for an array gives only its length.
    expect(tooClose($main[0]).join("; "), "elements closer than 16 px to a side").to.equal("");
  });

describe("Signed-in pages on a phone", () => {
  const user = newUser("phone");
  let metric = "";
  let category = "";

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);

    cy.request<Created>("POST", "/api/proxy/metric-categories", {
      name: CATEGORY_NAME,
      color: CATEGORY_DEFAULTS.color,
      icon: CATEGORY_DEFAULTS.icon,
    })
      .then(({ body }) => {
        category = `/metric-categories/${body.data.id}`;
        return cy.request<Created>("POST", "/api/proxy/metrics", {
          name: METRIC_NAME,
          defaultUnit: "beats per minute",
          categoryId: body.data.id,
          isPublic: false,
        });
      })
      .then(({ body }) => {
        metric = `/metrics/${body.data.id}`;
        // Three days whose average is a long number, so the dashboard card has figures of every kind.
        [61, 64, OLDEST_VALUE].forEach((logValue, daysAgo) => {
          cy.request("POST", LOGS, {
            metricId: body.data.id,
            type: "manual",
            logValue,
            loggedAt: new Date(STAMP - daysAgo * DAY_MS).toISOString(),
          });
        });
      });
  });

  beforeEach(() => {
    signInSession(user);
  });

  // `shows` is what has to be on the page first, so a pass cannot come from a loading state.
  const PAGES: readonly { label: string; path: () => string; shows: string }[] = [
    { label: "the dashboard", path: () => "/dashboard", shows: CHART },
    { label: "the metrics list", path: () => "/metrics", shows: `li:contains("${METRIC_NAME}")` },
    {
      label: "the categories list",
      path: () => "/metric-categories",
      shows: `li:contains("${CATEGORY_NAME}")`,
    },
    { label: "a category", path: () => category, shows: `li:contains("${METRIC_NAME}")` },
    { label: "a metric", path: () => metric, shows: CHART },
    {
      label: "a metric's logs",
      path: () => `${metric}/logs`,
      shows: `:contains("${OLDEST_VALUE}")`,
    },
    { label: "a metric's settings", path: () => `${metric}/settings`, shows: ':contains("Goal")' },
    { label: "the organization page", path: () => "/organization", shows: "h1" },
    { label: "the account page", path: () => "/account", shows: `:contains("${user.email}")` },
  ];

  for (const width of WIDTHS) {
    for (const { label, path, shows } of PAGES) {
      it(`keeps a margin on ${label} at ${width} px`, () => {
        cy.viewport(width, HEIGHT);
        cy.visitInTheme(path(), THEME);
        cy.get("main").find(shows).filter(":visible").should("have.length.at.least", 1);
        shouldKeepTheMargin();
      });
    }

    // Until #338 the button floated over the card, on top of a name that reached its corner. This
    // compares the name's box, which spans its column, so the result does not hang on where the
    // words happen to wrap.
    it(`keeps a metric's name clear of its edit button at ${width} px`, () => {
      cy.viewport(width, HEIGHT);
      cy.visitInTheme(metric, THEME);
      cy.get("h1").should(($name) => {
        const button = $name[0].ownerDocument.querySelector('button[aria-label="Edit Metric"]');
        expect(button, "the edit button").not.to.equal(null);
        expect($name[0].getBoundingClientRect().right, "where the name ends").to.be.at.most(
          button?.getBoundingClientRect().left ?? 0,
        );
      });
    });

    // The search box shared its row with the button and shrank until its hint was cut off after
    // "Search by", without the word that says what it finds (#345).
    it(`shows the whole hint of the logs search at ${width} px`, () => {
      cy.viewport(width, HEIGHT);
      cy.visitInTheme(`${metric}/logs`, THEME);
      cy.get('input[aria-label="Search by value"]').should(($input) => {
        const style = getComputedStyle($input[0]);
        const canvas = $input[0].ownerDocument.createElement("canvas").getContext("2d");
        if (!canvas) throw new Error("no canvas to measure the hint with");
        canvas.font = style.font;
        const room =
          $input[0].clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const hint = $input.attr("placeholder") ?? "";
        expect(canvas.measureText(hint).width, "width of the hint").to.be.within(1, room);
      });
    });

    it(`keeps a margin around a custom date range at ${width} px`, () => {
      cy.viewport(width, HEIGHT);
      cy.visitInTheme(metric, THEME);
      cy.get(CHART).should(VISIBLE);
      cy.get('select[aria-label="Range mode"]').select("Custom");
      cy.get('input[aria-label="End"]').should("exist");
      shouldKeepTheMargin();
    });

    // Until #337 the bar needed 387 px, so Account, where a phone user signs out, was cut off.
    // On this page the longest label is the current one, which is also bold: the tightest case.
    it(`shows all five tabs of the bottom bar at ${width} px`, () => {
      cy.viewport(width, HEIGHT);
      cy.visitInTheme("/organization", THEME);
      cy.get('nav[aria-label="Primary navigation"]').should(($nav) => {
        expect($nav.find('a[href="/account"]'), "the Account tab").to.have.length(1);
        expect(badTabs($nav[0]).join("; "), "labels cut off or overlapping").to.equal("");
      });
    });
  }

  // In the header and in the trail above it, which both ran off the screen until #338.
  it("breaks a metric's name that is one long word instead of cutting it off", () => {
    cy.request<Created>("POST", "/api/proxy/metrics", {
      name: `Bloodpressureafterthemorningwalkandcoffee${STAMP}`,
      defaultUnit: "mmHg",
      isPublic: false,
    }).then(({ body }) => {
      for (const width of WIDTHS) {
        cy.viewport(width, HEIGHT);
        cy.visitInTheme(`/metrics/${body.data.id}`, THEME);
        cy.contains("h1", String(STAMP)).should(VISIBLE);
        shouldKeepTheMargin();
      }
    });
  });

  // The suite's own address has hyphens, where the browser can break the line, so the account page
  // passed above while an ordinary address ran off the screen (#349).
  it("keeps a long email without a hyphen inside the account page", () => {
    const reader = { ...newUser("reader"), email: `christopher.wright${STAMP}@example.com` };
    registerUser(reader);
    signInSession(reader);

    for (const width of WIDTHS) {
      cy.viewport(width, HEIGHT);
      cy.visitInTheme("/account", THEME);
      cy.contains("dd", reader.email).should(VISIBLE);
      shouldKeepTheMargin();
    }
  });

  it("fits a metric's page and its chart to the screen after a turn to portrait", () => {
    cy.viewport(...LANDSCAPE);
    cy.visitInTheme(metric, THEME);
    cy.get(CHART).should(($canvas) => {
      expect($canvas[0].getBoundingClientRect().width).to.be.greaterThan(PORTRAIT[0]);
    });

    cy.viewport(...PORTRAIT);
    cy.document().should(({ documentElement }) => {
      expect(documentElement.scrollWidth).to.be.at.most(documentElement.clientWidth);
    });
    shouldKeepTheMargin();
  });
});
