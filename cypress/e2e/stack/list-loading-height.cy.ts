import { CATEGORY_DEFAULTS } from "../../../src/features/metric-categories/constants";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// The grey rows of a list are no taller than the shortest list that can replace them, one with a
// single item. Until #375 there were eight or ten, 432 or 544 px, and the page then got up to 448 px
// shorter. Scrolled down, that moves everything on it. The Logs tab, which has two placeholders, is
// in `metric-loading-height.cy.ts`.
// jsdom does no layout, so the unit tests cannot measure it.
// Needs the local stack: `npm run test:e2e:stack`.
const THEME = "light";
const VISIBLE = "be.visible";
const METRICS = "/api/proxy/metrics";
const CATEGORIES = "/api/proxy/metric-categories";
const ORGANIZATION = "/organization";
const ORGANIZATIONS = "/api/proxy/organizations";
const HOLD_MS = 1_000;
const WIDTHS = [390, 1280] as const;
// A low window, because a document is never shorter than its window.
const WINDOW_HEIGHT = 300;

type Created = { data: { id: string } };

/** Where the card under the organizations is. */
const top = () => cy.contains("main h2", "Members").then(($h) => $h[0].offsetTop);
const pageHeight = () => cy.document().its("documentElement.scrollHeight");

describe("A list while it loads", () => {
  const user = newUser("list-loading");
  let category = "";

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);

    cy.request<Created>("POST", CATEGORIES, {
      name: "Health",
      color: CATEGORY_DEFAULTS.color,
      icon: CATEGORY_DEFAULTS.icon,
    }).then(({ body }) => {
      category = `/metric-categories/${body.data.id}`;
      cy.request("POST", METRICS, {
        name: "Weight",
        defaultUnit: "kg",
        isPublic: false,
        categoryId: body.data.id,
      });
    });
  });

  beforeEach(() => {
    signInSession(user);
  });

  const LISTS = [
    { label: "metrics", path: () => "/metrics", request: METRICS, item: "Weight" },
    { label: "categories", path: () => "/metric-categories", request: CATEGORIES, item: "Health" },
    { label: "a category's metrics", path: () => category, request: METRICS, item: "Weight" },
  ] as const;

  for (const width of WIDTHS) {
    for (const { label, path, request, item } of LISTS) {
      for (const mode of ["pages", "scroll"] as const) {
        it(`does not shrink when one item arrives: ${label}, ${mode}, ${width} px`, () => {
          cy.viewport(width, WINDOW_HEIGHT);
          cy.intercept({ method: "GET", pathname: request }, (req) => {
            req.on("response", (res) => {
              res.setDelay(HOLD_MS);
            });
          });
          cy.visitInTheme(`${path()}?mode=${mode}`, THEME);

          cy.get("main .skeleton").should(VISIBLE);
          pageHeight().then((loading) => {
            cy.get("main tbody tr, main li").filter(`:visible:contains("${item}")`).should("exist");
            cy.get("main .skeleton").should("not.exist");
            pageHeight().should("be.at.least", loading);
          });
        });
      }
    }
  }

  // Other cards are under this list, so it may not grow either (#394).
  for (const width of [320, ...WIDTHS]) {
    it(`leaves the cards under a user's one organization where they are, ${width} px`, () => {
      cy.viewport(width, 844);
      cy.intercept({ method: "GET", pathname: ORGANIZATIONS }, (req) => {
        req.on("response", (res) => {
          res.setDelay(HOLD_MS);
        });
      });
      cy.visitInTheme(ORGANIZATION, THEME);

      cy.contains("main .card", "Your organizations").find(".skeleton").should(VISIBLE);
      top().then((loading) => {
        cy.contains("main li", "Current").should(VISIBLE);
        top().should("equal", loading);
      });
    });
  }

  // Nor may the button that comes with it, or for an owner only after the members (#428).
  for (const width of [320, ...WIDTHS]) {
    it(`leaves them there when "Leave" comes, ${width} px`, () => {
      cy.viewport(width, 844);
      cy.intercept("GET", "/api/proxy/organizations/*/members*", (req) => {
        req.on("response", (res) => {
          const { data } = res.body as { data: { members: object[] } };
          data.members.push({ ...data.members[0], membershipId: "id-of-other", userId: "other" });
          res.setDelay(HOLD_MS);
        });
      });
      cy.visitInTheme(ORGANIZATION, THEME);

      cy.contains("main li", "Current").should(VISIBLE).find("button").should("not.exist");
      top().then((loading) => {
        cy.contains("main li", "Current").contains("button", "Leave").should(VISIBLE);
        top().should("equal", loading);
      });
    });
  }

  // The cards under the members wait for them, so they are not pushed down (#426).
  for (const width of [320, ...WIDTHS]) {
    it(`shows the invites only once the members are there, ${width} px`, () => {
      cy.viewport(width, WINDOW_HEIGHT);
      cy.intercept("GET", "/api/proxy/organizations/*/members*", (req) => {
        req.on("response", (res) => {
          res.setDelay(HOLD_MS);
        });
      });
      cy.visitInTheme(ORGANIZATION, THEME);

      cy.contains("main li", "Current").should(VISIBLE);
      cy.contains("main .card", "Members").find(".skeleton").should(VISIBLE);
      cy.contains("main h2", "Invite a member").should("not.exist");
      pageHeight().then((loading) => {
        cy.contains("main li", user.email).should("exist");
        cy.contains("main h2", "Invite a member").should("exist");
        pageHeight().should("be.at.least", loading);
      });
    });
  }
});
