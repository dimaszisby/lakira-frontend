import type { StackUser } from "./stack";
import { newUser, registerUser, signIn, tokenFor, verifyEmail } from "./stack";

// What the Organization page's specs do as someone else, without the page (#424, #426, #428).

export type Organization = {
  organizationId: string;
  name: string;
  role: string;
  isCurrent: boolean;
};

const API = "/api/proxy";

/** Every organization of the signed-in user. */
export const myOrganizations = (): Cypress.Chainable<Organization[]> =>
  cy
    .request<{ data: { organizations: Organization[] } }>(`${API}/organizations`)
    .then(({ body }) => body.data.organizations);

/** The one that they have open. */
export const openOrganization = (): Cypress.Chainable<Organization> =>
  myOrganizations().then((organizations) => {
    const open = organizations.find(({ isCurrent }) => isCurrent);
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

/** Someone in the open organization of the signed-in user, who may be the user. */
const membershipOf = (email: string): Cypress.Chainable<string> =>
  openOrganization().then(({ organizationId }) =>
    membersOf(organizationId).then((members) => {
      const member = members.find((one) => one.email === email);
      if (!member) throw new Error(`${email} is not in the organization`);
      return member.membershipId;
    }),
  );

/** Removes someone from the open organization of the signed-in user, who owns it. */
export const removeFromOrganization = (email: string): void => {
  membershipOf(email).then((id) => {
    cy.request("DELETE", `${API}/memberships/${id}`);
  });
};

/** Makes someone an owner beside `owner`, who is signed in. */
export const makeOwner = (email: string, owner: StackUser): void => {
  membershipOf(email).then((id) => {
    cy.request("POST", `${API}/memberships/${id}/make-owner`, { currentPassword: owner.password });
  });
};

/** The signed-in owner becomes a member, when there is another owner. */
export const stepDown = ({ email }: StackUser): void => {
  membershipOf(email).then((id) => {
    cy.request("PATCH", `${API}/memberships/${id}`, { role: "member" });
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

/** The id of the organization that `organizationOf` made for two. */
export const SHARED = "@organizationId";

export const signInAs = (user: StackUser): void => {
  cy.clearCookies();
  signIn(user);
};

/** An owner, and someone who has joined their organization and has it open. */
export const organizationOf = (role: string, as: "admin" | "member" = "member") => {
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
