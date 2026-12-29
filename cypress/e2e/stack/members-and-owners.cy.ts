import { SESSION_COOKIE_NAME } from "../../../src/constants/app";
import { THEMES } from "../../support/a11y";
import { checkDialogGaps, DIALOG } from "../../support/dialog";
import { pressWhenReady } from "../../support/late-answer";
import { shouldHoldItsText, shouldKeepTheMargin } from "../../support/margin";
import {
  acceptInvite,
  asSomeoneElse,
  membersOf,
  openOrganization,
  openTheOther,
  removeFromOrganization,
  sendInvite,
} from "../../support/organization";
import type { StackUser } from "../../support/stack";
import { newUser, preflightStack, registerUser, signIn, verifyEmail } from "../../support/stack";

// #426: an owner hands the organization over, and someone who was removed is told so.
// `MemberList.int.test.tsx` has every answer the backend can give; here are the ones that need the
// real one, or a screen. Needs the local stack: `npm run test:e2e:stack`.
const THEME = "light";
const PAGE = "/organization";
const LOGIN = "/login";
const DASHBOARD = "/dashboard";
const VISIBLE = "be.visible";
const GONE = "not.exist";
const HAVE_TEXT = "have.text";
const CHANGE_ROLE = "Change role";
const ENDED =
  "You are no longer a member of the organization you had open. Sign in again to go on.";
const ONLY_OWNER = "You are the only owner. To step down, make someone else an owner first.";
const PASSWORD = `${DIALOG} input[name="currentPassword"]`;
/** The id of the organization that both are in. */
const SHARED = "@organizationId";
const PHONE_WIDTH = 320;

const row = (email: string) =>
  cy.contains("main h2", "Members").closest(".card").contains("li", email);
const dialogButton = (name: string) => cy.get(DIALOG).contains("button", name);
const choose = (role: string) => cy.get(DIALOG).contains("label", role).click();
const openPage = () => cy.visitInTheme(PAGE, THEME);
const signInAs = (user: StackUser) => {
  cy.clearCookies();
  signIn(user);
};

describe("The members of an organization", () => {
  /** An owner, and someone who has joined their organization and has it open. */
  const organizationOf = (role: string, as: "admin" | "member" = "member") => {
    const owner = newUser(`${role}-owner`);
    const joiner = newUser(`${role}-joiner`);
    registerUser(owner);
    verifyEmail(owner);
    registerUser(joiner);
    signInAs(owner);
    sendInvite(joiner.email, as);
    openOrganization().its("organizationId").as(SHARED.slice(1));
    acceptInvite(joiner);
    signInAs(joiner);
    cy.get<string>(SHARED).then(openTheOther);
    return { owner, joiner };
  };

  /** What someone does who reads that they were removed. */
  const signInThroughTheForm = ({ email, password }: StackUser) => {
    pressWhenReady(() => cy.get('input[name="email"]'));
    cy.get('input[name="email"]').type(email);
    cy.get('input[name="password"]').type(password, { log: false });
    cy.get('form button[type="submit"]').click();
    cy.location("pathname").should("eq", DASHBOARD);
    cy.contains("h1", "Dashboard").should(VISIBLE);
  };

  before(() => {
    preflightStack();
  });

  it("are handed over: one is made an owner, the first steps down and is removed", () => {
    const { owner, joiner } = organizationOf("handover");

    // Neither button, and no reason either, for someone who is not an owner.
    openPage();
    row(joiner.email).should("contain", "You").and("contain", "Member");
    cy.contains("main button", CHANGE_ROLE).should(GONE);

    signInAs(owner);
    openPage();
    row(owner.email).should("contain", ONLY_OWNER).find("button").should(GONE);
    row(joiner.email).contains("button", CHANGE_ROLE).click();
    choose("Owner");
    cy.get(DIALOG).should("contain", "they can remove you");
    cy.get(PASSWORD).type("not-the-password");
    dialogButton(CHANGE_ROLE).click();
    cy.get(DIALOG).contains("Current password is incorrect").should(VISIBLE);
    cy.focused().should("match", PASSWORD).clear();
    cy.focused().type(`${owner.password}{enter}`);

    cy.get(DIALOG).should(GONE);
    cy.focused().should(HAVE_TEXT, `${joiner.username} is now an owner.`);
    row(joiner.email).should("contain", "Owner");

    row(owner.email).contains("button", CHANGE_ROLE).click();
    choose("Admin");
    dialogButton(CHANGE_ROLE).click();
    cy.focused().should(HAVE_TEXT, "You are now an admin.");
    cy.contains("main button", CHANGE_ROLE).should(GONE);
    // An admin still invites.
    cy.contains("h2", "Invite a member").should(VISIBLE);

    signInAs(joiner);
    cy.get<string>(SHARED).then(openTheOther);
    openPage();
    row(owner.email).contains("button", "Remove").click();
    cy.focused().should(HAVE_TEXT, "Cancel");
    dialogButton("Remove").click();
    cy.focused().should(HAVE_TEXT, `${owner.username} was removed and no longer has access.`);
    cy.contains("main li", owner.email).should(GONE);

    // It was their only organization, so they get a new, empty one of their own.
    cy.clearCookies();
    cy.visit(LOGIN);
    signInThroughTheForm(owner);
    openOrganization().then(({ organizationId, role }) => {
      cy.get(SHARED).should("not.equal", organizationId);
      expect(role).to.equal("owner");
      membersOf(organizationId).should("have.length", 1);
    });
  });

  it("are told on the open page that they were removed, and can sign in again", () => {
    const { owner, joiner } = organizationOf("open-page");
    cy.viewport(1280, 800);
    cy.visit(DASHBOARD);
    cy.contains("h1", "Dashboard").should(VISIBLE);

    asSomeoneElse(owner, () => removeFromOrganization(joiner.email));
    pressWhenReady(() => cy.get('a[href="/metrics"]').filter(":visible").first());
    cy.contains(ENDED).should(VISIBLE);

    cy.visit(LOGIN);
    signInThroughTheForm(joiner);
  });

  for (const theme of THEMES) {
    it(`are told at sign-in that they were removed while they were away (${theme})`, () => {
      const { owner, joiner } = organizationOf(`away-${theme}`);
      asSomeoneElse(owner, () => removeFromOrganization(joiner.email));
      // What a browser has after the 15 minutes of the access token.
      cy.setCookie(SESSION_COOKIE_NAME, "not-a-token", {
        path: "/",
        secure: true,
        httpOnly: true,
        hostOnly: true,
      });

      cy.visitInTheme("/metrics", theme);
      cy.contains(ENDED).should(VISIBLE);
      cy.location().should(({ pathname, search }) => {
        expect(pathname + search).to.equal(LOGIN);
      });
      cy.checkPageA11y(`the sign-in form after a removal (${theme})`);
      signInThroughTheForm(joiner);
    });

    it(`fit a narrow phone with a long address, and pass axe (${theme})`, () => {
      const owner = newUser(`narrow-${theme}`);
      // No hyphen: a browser breaks a line there, and nowhere else in an address.
      const word = `maximilianschwarzenberger${theme}${Date.now()}`;
      const guest = { ...newUser("guest"), email: `${word}@example.com`, username: word };
      registerUser(owner);
      verifyEmail(owner);
      registerUser(guest);
      signInAs(owner);
      sendInvite(guest.email);
      acceptInvite(guest);
      signInAs(owner);

      cy.viewport(PHONE_WIDTH, 844);
      cy.visitInTheme(PAGE, theme);
      row(guest.email).should(VISIBLE);
      cy.checkPageA11y(`the members (${theme})`);
      shouldKeepTheMargin();
      shouldHoldItsText(`li:contains("${guest.email}") p`);

      const shouldFit = (label: string) => {
        checkDialogGaps();
        shouldHoldItsText(DIALOG);
        shouldHoldItsText(`${DIALOG} p`);
        cy.checkPageA11y(`${label} (${theme})`);
      };
      row(guest.email).contains("button", CHANGE_ROLE).click();
      shouldFit("changing a role");
      dialogButton(CHANGE_ROLE).click();
      cy.contains("Choose another role").should(VISIBLE);
      choose("Owner");
      cy.get(PASSWORD).should(VISIBLE);
      shouldFit("making an owner");
      dialogButton("Cancel").click();
      cy.get(DIALOG).should(GONE);
      cy.focused().should("contain", CHANGE_ROLE);

      row(guest.email).contains("button", "Remove").click();
      cy.get(DIALOG).should(VISIBLE).and("contain", guest.email);
      shouldFit("removing a member");
    });
  }
});
