import type { StackUser } from "./stack";
import { signIn, tokenFor } from "./stack";

// What the Organization page's specs do as someone else, without the page (#424, #426).

type Organization = { organizationId: string; name: string; role: string; isCurrent: boolean };

const API = "/api/proxy";

/** The organization that the signed-in user has open. */
export const openOrganization = (): Cypress.Chainable<Organization> =>
  cy
    .request<{ data: { organizations: Organization[] } }>(`${API}/organizations`)
    .then(({ body }) => {
      const open = body.data.organizations.find(({ isCurrent }) => isCurrent);
      if (!open) throw new Error("the user has no open organization");
      return open;
    });

/** Invites someone into the open organization of the signed-in user, whose address is verified. */
export const sendInvite = (email: string, role: "admin" | "member" = "member"): void => {
  openOrganization().then(({ organizationId }) => {
    cy.request("POST", `${API}/organizations/${organizationId}/invites`, { email, role });
  });
};

/** Signs `user` in, and has them accept the newest invite sent to them. */
export const acceptInvite = (user: StackUser): void => {
  cy.clearCookies();
  signIn(user);
  tokenFor(user.email, "invite").then((token) => {
    cy.request("POST", `${API}/invites/accept`, { token });
  });
};

/** Moves the signed-in user to another of their organizations. */
export const openTheOther = (organizationId: string): void => {
  cy.request("POST", `${API}/auth/switch-org`, { organizationId });
};

type Member = { membershipId: string; email: string; role: string };

/** Everyone in the open organization of the signed-in user. */
export const membersOf = (organizationId: string): Cypress.Chainable<Member[]> =>
  cy
    .request<{ data: { members: Member[] } }>(`${API}/organizations/${organizationId}/members`)
    .then(({ body }) => body.data.members);

/** Removes someone from the open organization of the signed-in user, who owns it. */
export const removeFromOrganization = (email: string): void => {
  openOrganization().then(({ organizationId }) => {
    membersOf(organizationId).then((members) => {
      const member = members.find((one) => one.email === email);
      if (!member) throw new Error(`${email} is not in the organization`);
      cy.request("DELETE", `${API}/memberships/${member.membershipId}`);
    });
  });
};

/** Does something as another user, then gives the browser its own session back. The page stays. */
export const asSomeoneElse = (user: StackUser, act: () => void): void => {
  cy.getAllCookies().then((own) => {
    cy.clearCookies();
    signIn(user);
    act();
    cy.clearCookies();
    own.forEach(({ name, value, path, secure, httpOnly }) => {
      cy.setCookie(name, value, { path, secure, httpOnly, hostOnly: true });
    });
  });
};
