import { SESSION_COOKIE_NAME } from "../../../src/constants/app";
import type { Theme } from "../../support/a11y";
import { THEMES } from "../../support/a11y";
import { checkDialogGaps, DIALOG } from "../../support/dialog";
import { shouldHoldItsText, shouldKeepTheMargin } from "../../support/margin";
import {
  acceptInvite,
  asSomeoneElse,
  makeOwner,
  membersOf,
  myOrganizations,
  openOrganization,
  openTheOther,
  organizationOf,
  sendInvite,
  SHARED,
  signInAs,
  stepDown,
} from "../../support/organization";
import { newUser, preflightStack, registerUser, verifyEmail } from "../../support/stack";

// #428: someone leaves the organization they have open, and stays signed in. Every answer the backend
// can give is in `OrganizationSwitcher.int.test.tsx`; here are the ones that need the real one, or a
// screen. Needs the local stack: `npm run test:e2e:stack`.
const THEME = "light";
const PAGE = "/organization";
const DASHBOARD = "/dashboard";
const VISIBLE = "be.visible";
const GONE = "not.exist";
const PATH = "pathname";
const PHONE_WIDTH = 320;
const ONLY_OWNER =
  "You are the only owner. To step down or leave, make someone else an owner first.";
const NOT_LEFT = "Nothing was changed just now.";

const organizations = () => cy.contains("main h2", "Your organizations").closest(".card");
const leaveButton = () => organizations().contains("li", "Current").contains("button", "Leave");
const dialogButton = (name: string) => cy.get(DIALOG).contains("button", name);

const openDialog = (theme: Theme = THEME) => {
  cy.visitInTheme(PAGE, theme);
  leaveButton().click();
  cy.get(DIALOG).should(VISIBLE);
  cy.focused().should("have.text", "Cancel");
};
const leave = () => {
  dialogButton("Leave").click();
  cy.location(PATH).should("eq", DASHBOARD);
  cy.contains("h1", "Dashboard").should(VISIBLE);
};

/** Both cookies are of a session that goes on: the access token's 15 minutes are over here. */
const shouldStaySignedIn = () => {
  cy.setCookie(SESSION_COOKIE_NAME, "not-a-token", {
    path: "/",
    secure: true,
    httpOnly: true,
    hostOnly: true,
  });
  cy.visit("/metrics");
  cy.location(PATH).should("eq", "/metrics");
  cy.contains("h1", "Metrics").should(VISIBLE);
};

describe("Someone who leaves an organization", () => {
  before(() => {
    preflightStack();
  });

  it("goes on in the one they have been in the longest, still signed in", () => {
    const { joiner } = organizationOf("leave");
    myOrganizations().then((all) => {
      // Their own came first.
      const [own, shared] = all;
      expect(shared.isCurrent, "the shared organization is open").to.equal(true);

      openDialog();
      cy.get(DIALOG)
        .should("contain", `You lose access to ${shared.name} at once.`)
        .and("contain", `Afterwards you are in ${own.name}.`);
      leave();

      shouldStaySignedIn();
      cy.visitInTheme(PAGE, THEME);
      organizations().contains("li", own.name).should("contain", "Current");
      organizations().contains("li", shared.name).should(GONE);
      cy.contains("main li", joiner.email).should("contain", "You");
      myOrganizations().should("have.length", 1);
    });
  });

  it("can be a former owner, who gets a new, empty one if it was their only one", () => {
    const { owner, joiner } = organizationOf("handover");
    signInAs(owner);
    makeOwner(joiner.email, owner);
    stepDown(owner);

    openDialog();
    cy.get(DIALOG).should(
      "contain",
      "This is your only organization, so you get a new, empty one.",
    );
    leave();

    shouldStaySignedIn();
    openOrganization().then(({ organizationId, role }) => {
      cy.get(SHARED).should("not.equal", organizationId);
      expect(role).to.equal("owner");
      membersOf(organizationId).should("have.length", 1);
    });
    signInAs(joiner);
    cy.get<string>(SHARED).then((id) => {
      openTheOther(id);
      membersOf(id).should((members) => {
        expect(members.map(({ email }) => email)).to.deep.equal([joiner.email]);
      });
    });
  });

  it("does not leave the one that another tab has opened, and is told so", () => {
    organizationOf("other-tab");
    myOrganizations().then(([own, shared]) => {
      openDialog();
      // The other tab: the session is the same.
      openTheOther(own.organizationId);
      dialogButton("Leave").click();

      cy.get(DIALOG).should(GONE);
      cy.contains('main [role="alert"]', NOT_LEFT).should(VISIBLE);
      cy.focused().should("contain", NOT_LEFT);
      cy.location().should(({ pathname, search }) => {
        expect(pathname + search).to.equal(PAGE);
      });
      organizations().contains("li", own.name).should("contain", "Current");
      organizations().contains("li", shared.name).contains("button", "Switch").should(VISIBLE);
      cy.checkPageA11y("the organization page after a leave that did not happen");

      // Back brings the page back as the server sent it, and the message must not come with it.
      cy.get('a[href="/metrics"]').filter(":visible").first().click();
      cy.contains("h1", "Metrics").should(VISIBLE);
      cy.go("back");
      organizations().contains("li", "Current").should(VISIBLE);
      cy.contains(NOT_LEFT).should(GONE);

      cy.reload();
      organizations().contains("li", "Current").should(VISIBLE);
      cy.contains(NOT_LEFT).should(GONE);
    });
  });

  it("cannot be the only owner, also when they became it a moment ago", () => {
    const { owner, joiner } = organizationOf("last-owner");
    signInAs(owner);
    makeOwner(joiner.email, owner);

    openDialog();
    asSomeoneElse(joiner, () => {
      cy.get<string>(SHARED).then(openTheOther);
      stepDown(joiner);
    });
    dialogButton("Leave").click();

    cy.focused().should("have.text", ONLY_OWNER);
    cy.get(DIALOG).should(GONE);
    organizations().contains("li", "Current").contains("button", "Leave").should(GONE);
    cy.contains("main li", owner.email).should("contain", ONLY_OWNER);
  });

  for (const theme of THEMES) {
    it(`reads it all on a narrow phone, with a long name (${theme})`, () => {
      // No hyphen: a browser breaks a line there, and nowhere else in a name.
      const word = `maximilianschwarzenberger${theme}${Date.now()}`;
      const owner = { ...newUser("narrow"), username: word };
      const guest = newUser(`narrow-guest-${theme}`);
      registerUser(owner);
      verifyEmail(owner);
      registerUser(guest);
      signInAs(owner);
      sendInvite(guest.email);
      openOrganization().then(({ organizationId, name }) => {
        expect(name, "the organization is named after its owner").to.contain(word);
        acceptInvite(guest);
        signInAs(guest);
        openTheOther(organizationId);
      });

      cy.viewport(PHONE_WIDTH, 844);
      cy.visitInTheme(PAGE, theme);
      leaveButton().should(VISIBLE);
      cy.checkPageA11y(`the organization that can be left (${theme})`);
      shouldKeepTheMargin();

      leaveButton().click();
      cy.get(DIALOG).should(VISIBLE).and("contain", word);
      checkDialogGaps();
      shouldHoldItsText(DIALOG);
      shouldHoldItsText(`${DIALOG} p`);
      cy.checkPageA11y(`leaving (${theme})`);

      dialogButton("Cancel").click();
      cy.get(DIALOG).should(GONE);
      cy.focused().should("contain", "Leave");
    });
  }
});
