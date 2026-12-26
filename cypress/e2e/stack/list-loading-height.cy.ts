import { CATEGORY_DEFAULTS } from "../../../src/features/metric-categories/constants";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// The grey rows of a list are no taller than the shortest list that can replace them, one with a
// single item. Until #375 there were eight or ten, 432 or 544 px, and the page then got up to 448 px
// shorter. Scrolled down, that moves everything on it. The Logs tab, which has two placeholders, is
// in `metric-loading-height.cy.ts`.
// jsdom does no layout, so the unit tests cannot measure it.
// Needs the local stack: `npm run test:e2e:stack`.
const THEME = "light";
const METRICS = "/api/proxy/metrics";
const CATEGORIES = "/api/proxy/metric-categories";
const HOLD_MS = 1_000;
const WIDTHS = [390, 1280] as const;
// A low window, because a document is never shorter than its window.
const WINDOW_HEIGHT = 300;

type Created = { data: { id: string } };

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

          cy.get("main .skeleton").should("be.visible");
          pageHeight().then((loading) => {
            cy.get("main tbody tr, main li").filter(`:visible:contains("${item}")`).should("exist");
            cy.get("main .skeleton").should("not.exist");
            pageHeight().should("be.at.least", loading);
          });
        });
      }
    }
  }
});
