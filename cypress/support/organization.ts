import type { StackUser } from "./stack";
import { signIn, tokenFor } from "./stack";

// What the Organization page's specs do as someone else, without the page (#424).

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
