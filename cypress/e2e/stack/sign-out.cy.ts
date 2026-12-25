import { THEMES } from "../../support/a11y";
import { checkDialogGaps, DIALOG } from "../../support/dialog";
import { newUser, preflightStack, registerUser, signIn } from "../../support/stack";

// Signing out, from the desktop sidebar and, below `lg`, from the account page. No spec did it
// until 2026-10-18 (register row F-50), and its toast had never shown, because nothing mounted a
// `<Toaster>` (F-53). Below 1024 px there was no way to sign out until kit `mobile-sign-out`
// (F-48): the drawer that held the button was never opened, and was removed (D-01).
// Each test signs in afresh, since signing out ends the session a cached one would restore.
// Needs the local stack: `npm run test:e2e:stack`.
const DASHBOARD = "/dashboard";
const LOGIN = "/login";
const SIGN_OUT = "Sign out";
const TOAST = "Logged out successfully";
const DESKTOP_WIDTH = 1280;
const PHONE_WIDTH = 600;
/** Below 480 px the dialog is as wide as the screen allows, so its own width no longer centres it. */
const NARROW_WIDTHS = [390, 320];
const HEIGHT = 800;
const VISIBLE = "be.visible";

// The dialog's confirm button shares the trigger's name (D-02), so it is found inside the dialog.
const confirmSignOut = () => {
  cy.get(DIALOG).contains("button", SIGN_OUT).click();
};

const assertSignedOut = (theme: string) => {
  cy.location("pathname").should("eq", LOGIN);
  cy.contains('[role="status"]', TOAST).should(VISIBLE);
  // Sign-out loads /login as a new document (S-19, #264); the page drops the flag that brought
  // the toast, so a reload does not repeat it.
  cy.location("search").should("eq", "");

  // Contrast is the point: the toast's colours are new. The check after it shows axe ran with
  // the toast on the page, not after it had gone.
  cy.checkPageA11y(`login after signing out (${theme})`);
  cy.contains('[role="status"]', TOAST).should("exist");

  // The session is gone, not just the page: a signed-in page sends the browser to sign in.
  cy.visit(DASHBOARD);
  cy.location("pathname").should("eq", LOGIN);
};

describe("Signing out", () => {
  const user = newUser("signout");

  before(() => {
    preflightStack();
    registerUser(user);
  });

  // S-19 (#264): sign-out used to navigate client-side, so the signed-in pages' data stayed in
  // memory, and Back showed it to whoever used the browser next. It now loads a new document.
  // Cypress runs with the back-forward cache off, so this proves Back re-requests the page; a
  // browser restoring a frozen page from that cache is not something it can see. That case is
  // `useReloadOnBackForwardRestore.test.ts` and a manual check in the PR for #286 (ADR-0065).
  it("leaves nothing of the account behind for Back to show", () => {
    cy.viewport(DESKTOP_WIDTH, HEIGHT);
    signIn(user);
    cy.visit("/account");
    cy.contains(user.email).should(VISIBLE);

    cy.get("aside").contains("button", SIGN_OUT).click();
    confirmSignOut();
    cy.location("pathname").should("eq", LOGIN);

    cy.go("back");
    cy.location("pathname").should("eq", LOGIN);
    cy.contains(user.email).should("not.exist");
  });

  // Until #354 the dialog's right side ran 16 px off a phone's screen. The phone tests below did not
  // see it, because 600 px leaves room for the whole dialog.
  it("keeps the question on a narrow phone's screen", () => {
    cy.viewport(NARROW_WIDTHS[0], HEIGHT);
    signIn(user);
    cy.visit("/account");
    cy.get("main").contains("button", SIGN_OUT).click();

    for (const width of NARROW_WIDTHS) {
      cy.viewport(width, HEIGHT);
      checkDialogGaps();
    }
  });

  for (const theme of THEMES) {
    it(`signs out from the sidebar and says so, in the ${theme} theme`, () => {
      cy.viewport(DESKTOP_WIDTH, HEIGHT);
      signIn(user);
      cy.visitInTheme(DASHBOARD, theme);

      cy.get("aside").contains("button", SIGN_OUT).click();
      confirmSignOut();

      assertSignedOut(theme);
    });

    it(`signs out from the account page on a phone, in the ${theme} theme`, () => {
      cy.viewport(PHONE_WIDTH, HEIGHT);
      signIn(user);
      cy.visitInTheme(DASHBOARD, theme);

      // The bottom bar is the only navigation below `lg`; its Account tab leads to the control.
      cy.get('nav[aria-label="Primary navigation"]').find('a[href="/account"]').click();
      cy.location("pathname").should("eq", "/account");
      cy.get("aside").should("not.be.visible");

      cy.get("main").contains("button", SIGN_OUT).should(VISIBLE).click();
      confirmSignOut();

      assertSignedOut(theme);
    });
  }
});
