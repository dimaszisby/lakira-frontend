import { THEMES } from "../../support/a11y";
import { checkDialogGaps, DIALOG } from "../../support/dialog";
import { shouldKeepTheMargin } from "../../support/margin";
import {
  acceptInvite,
  openOrganization,
  openTheOther,
  sendInvite,
} from "../../support/organization";
import {
  newUser,
  preflightStack,
  registerUser,
  signIn,
  tokenFor,
  verifyEmail,
} from "../../support/stack";

// #424: an owner or an admin sees the invites that wait, and cancels one. `WaitingInvitesCard.int.test.tsx`
// has every answer the backend can give; here are the ones that need the real one, or a screen.
// Needs the local stack: `npm run test:e2e:stack`.
const THEME = "light";
const PAGE = "/organization";
const VISIBLE = "be.visible";
const GONE = "not.exist";
const HAVE_LENGTH = "have.length";
const NONE = "No invite is waiting.";
const CANCEL = "Cancel invite";
const PHONE_WIDTH = 320;

const card = () => cy.contains("main h2", "Invites that wait").closest(".card");
const row = (email: string) => card().contains("li", email);
/** Text can run out of its box without moving the box's sides, so this asks for the text's width. */
const shouldHoldItsText = (selector: string) =>
  cy.get(selector).should(($elements) => {
    $elements.each((_index, { scrollWidth, clientWidth, textContent }) => {
      expect(scrollWidth, `width of "${textContent}"`).to.be.at.most(clientWidth);
    });
  });
const dialogButton = (name: string) => cy.get(DIALOG).contains("button", name);

describe("The invites that wait", () => {
  const owner = newUser("inviter");
  const member = newUser("joiner");
  /** Of someone who has no account: an invite does not need one. */
  const guest = (role: string) => newUser(role).email;

  const openPage = () => cy.visitInTheme(PAGE, THEME);
  const send = (email: string, role = "member") => {
    cy.contains("form", "Send invitation").within(() => {
      cy.get('input[name="email"]').type(email);
      cy.get('select[name="role"]').select(role);
      cy.contains("button", "Send invitation").click();
    });
    cy.contains("Invitation sent.").should(VISIBLE);
  };

  before(() => {
    preflightStack();
    registerUser(owner);
    verifyEmail(owner);
    registerUser(member);
  });

  beforeEach(() => {
    cy.clearCookies();
    signIn(owner);
  });

  it("lists an invite as soon as it is sent, once for an address, and cancels it", () => {
    const email = guest("cancelled");
    openPage();
    card().contains(NONE).should(VISIBLE);

    send(email);
    row(email).should("contain", `Member, invited by ${owner.username}`).and("contain", "Expires");
    send(email, "admin");
    row(email).should("contain", `Admin, invited by ${owner.username}`);
    card().find("li").should(HAVE_LENGTH, 1);

    row(email).contains("button", CANCEL).click();
    cy.focused().should("have.text", "Keep it").click();
    cy.get(DIALOG).should(GONE);
    cy.focused().should("contain", `${CANCEL} to ${email}`).click();
    dialogButton(CANCEL).click();

    cy.get(DIALOG).should(GONE);
    cy.focused().should(
      "have.text",
      `The invite to ${email} was cancelled. Its link no longer works.`,
    );
    card().find("li").should(GONE);
    card().contains(NONE).should(VISIBLE);
  });

  it("cancels an invite whose link the person it was for can then not use", () => {
    // They have an account, and one invite only: the backend also refuses another person, and the
    // link of an invite that was sent again.
    const invited = newUser("uninvited");
    registerUser(invited);
    signIn(owner);
    sendInvite(invited.email);
    openPage();
    row(invited.email).contains("button", CANCEL).click();
    dialogButton(CANCEL).click();
    cy.focused().should("contain", `The invite to ${invited.email} was cancelled.`);

    cy.clearCookies();
    signIn(invited);
    tokenFor(invited.email, "invite").then((token) => {
      cy.request({
        method: "POST",
        url: "/api/proxy/invites/accept",
        body: { token },
        failOnStatusCode: false,
      })
        .its("status")
        .should("equal", 400);
    });
  });

  it("says that an invite was accepted while the page was open, and offers its new member none", () => {
    sendInvite(member.email);
    openOrganization().its("organizationId").as("organizationId");
    openPage();
    row(member.email).should(VISIBLE);

    acceptInvite(member);
    cy.clearCookies();
    signIn(owner);
    row(member.email).contains("button", CANCEL).click();
    dialogButton(CANCEL).click();
    cy.focused().should(
      "have.text",
      `The invite to ${member.email} was already accepted, cancelled or sent again. The list shows what still waits.`,
    );
    card().contains(NONE).should(VISIBLE);

    // The same organization, opened by its new member.
    cy.clearCookies();
    signIn(member);
    cy.get<string>("@organizationId").then(openTheOther);
    cy.intercept("GET", "/api/proxy/organizations/*/invites*").as("invites");
    openPage();
    cy.contains("main tbody tr", owner.email).should(VISIBLE);
    cy.contains("main li", "Current").should("contain", "Member");
    cy.contains("h2", "Invite a member").should(GONE);
    cy.contains("h2", "Invites that wait").should(GONE);
    cy.get("@invites.all").should(HAVE_LENGTH, 0);
  });

  for (const theme of THEMES) {
    it(`fits a narrow phone with a long address, and passes axe (${theme})`, () => {
      // No hyphen: a browser breaks a line there, and nowhere else in an address.
      const email = `maximilian.schwarzenberger.${theme}${Date.now()}@example.com`;
      sendInvite(email, "admin");
      cy.viewport(PHONE_WIDTH, 844);
      cy.visitInTheme(PAGE, theme);
      row(email).should(VISIBLE);
      cy.checkPageA11y(`organization with a waiting invite (${theme})`);
      shouldKeepTheMargin();
      shouldHoldItsText(`li:contains("${email}") p`);

      row(email).contains("button", CANCEL).click();
      cy.get(DIALOG).should(VISIBLE).and("contain", email);
      checkDialogGaps();
      shouldHoldItsText(DIALOG);
      shouldHoldItsText(`${DIALOG} p`);
      cy.checkPageA11y(`cancelling an invite (${theme})`);
    });
  }
});
