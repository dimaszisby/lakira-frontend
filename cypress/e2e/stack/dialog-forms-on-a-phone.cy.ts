import { CATEGORY_DEFAULTS } from "../../../src/features/metric-categories/constants";
import { pressEnter, REFUSAL, REFUSED } from "../../support/focus";
import { newUser, preflightStack, registerUser, signInSession } from "../../support/stack";

// The forms in a dialog, where they don't fit on the screen. Until 2026-12-30 a refused save showed
// its message at the top of the form, above the part that a phone shows (#406), and the metric form
// changed width with every message under a field (#404).
// jsdom does no layout, so the unit tests cannot measure any of it.
// Needs the local stack: `npm run test:e2e:stack`.
type Created = { data: { id: string } };

const THEME = "light";
const DIALOG = '[role="dialog"]';
const FORM = `${DIALOG} form`;
const SUBMIT = `${DIALOG} button[type="submit"]`;
const DELETE = `${DIALOG} button[data-variant="destructive"]`;
const NAME = `${DIALOG} input[name="name"]`;
// What a phone's browser leaves with its bars on screen, and a phone on its side.
const SCREENS = [
  [390, 664],
  [844, 390],
] as const;
const WIDTHS = [1280, 390] as const;
// Tall enough for the form with its message. On Linux, so in CI, a dialog that starts to scroll gets
// a scrollbar, which takes 15 px of the form.
const TALL = 1000;
const TOO_LONG = "a".repeat(129);

/** On the screen, and inside the part of the dialog that shows. */
const shouldBeOnScreen = (text: string) =>
  cy.contains(`${DIALOG} [role="alert"]`, text).should(($message) => {
    const message = $message[0].getBoundingClientRect();
    const dialog = $message.closest(DIALOG)[0].getBoundingClientRect();
    expect(message.top, "its top").to.be.at.least(dialog.top);
    expect(message.bottom, "its bottom").to.be.at.most(dialog.bottom);
  });

const widthOf = ($element: JQuery) => $element[0].getBoundingClientRect().width;

describe("The forms in a dialog on a phone", () => {
  const user = newUser("dialog-forms");
  let category = "";
  let metric = "";
  let log = "";

  before(() => {
    preflightStack();
    registerUser(user);
    signInSession(user);
    cy.request<Created>("POST", "/api/proxy/metric-categories", {
      name: "Health",
      color: CATEGORY_DEFAULTS.color,
      icon: CATEGORY_DEFAULTS.icon,
    }).then(({ body }) => {
      category = `/metric-categories/${body.data.id}`;
    });
    cy.request<Created>("POST", "/api/proxy/metrics", {
      name: "Pulse",
      defaultUnit: "bpm",
      isPublic: false,
    }).then(({ body }) => {
      const metricId = body.data.id;
      metric = `/metrics/${metricId}`;
      cy.request<Created>("POST", "/api/proxy/metric-logs", {
        metricId,
        type: "manual",
        logValue: 61,
        loggedAt: new Date().toISOString(),
      }).then(({ body: created }) => {
        log = `${metric}/logs/${created.data.id}`;
      });
    });
  });

  beforeEach(() => signInSession(user));

  const FORMS = [
    { label: "metric", path: () => `${metric}/edit`, field: NAME, hasDelete: true },
    { label: "category", path: () => `${category}/edit`, field: NAME, hasDelete: true },
    {
      label: "log",
      path: () => log,
      field: `${DIALOG} input[name="logValue"]`,
      hasDelete: true,
    },
    // It has no text field that is always there.
    { label: "settings", path: () => `${metric}/settings/edit`, field: null, hasDelete: false },
  ];

  for (const [width, height] of SCREENS) {
    for (const { label, path, field, hasDelete } of FORMS) {
      it(`shows why the ${label} form was refused, at ${width} x ${height}`, () => {
        cy.viewport(width, height);
        cy.intercept({ method: /^(POST|PUT|PATCH|DELETE)$/, url: "/api/proxy/**" }, REFUSED);
        cy.visitInTheme(path(), THEME);

        for (const control of [SUBMIT, field, hasDelete ? DELETE : null]) {
          if (!control) continue;
          cy.get(control).should("be.enabled").focus();
          pressEnter();
          shouldBeOnScreen(REFUSAL);
          cy.focused().should("match", control);
        }
      });
    }
  }

  for (const width of WIDTHS) {
    it(`keeps the width of the metric form when a message appears, at ${width} px`, () => {
      cy.viewport(width, TALL);
      cy.visitInTheme("/metrics/new", THEME);
      cy.get(NAME).should("be.visible");

      cy.get(FORM).then(($form) => {
        const before = widthOf($form);
        cy.get(NAME).type(TOO_LONG, { delay: 0 });
        cy.contains(FORM, "must be at most").should("be.visible");
        cy.get(DIALOG).should(($dialog) => {
          expect($dialog[0].scrollHeight, "no scrolling").to.equal($dialog[0].clientHeight);
        });
        cy.get(FORM).should(($same) => expect(widthOf($same)).to.equal(before));
      });
    });
  }
});
