import { newUser, preflightStack, registerUser, signIn } from "../../support/stack";

// The backend marks the caller's own session by the refresh cookie, which reaches it only because
// the proxy sends it to this operation (ADR-0073). No page shows the list yet, so this asks the
// proxy itself. Needs the local stack: `npm run test:e2e:stack`.
type SessionList = { data: { sessions: { id: string; isCurrent: boolean }[] } };

describe("Listing the caller's sessions through the proxy", () => {
  const user = newUser("sess");

  before(() => {
    preflightStack();
    registerUser(user);
  });

  it("marks exactly one session as the caller's, and lists it first", () => {
    // Registering signed in once. Signing in twice more leaves other sessions open beside this one.
    signIn(user);
    signIn(user);

    cy.request<SessionList>("/api/proxy/auth/sessions").then(({ body }) => {
      const { sessions } = body.data;
      expect(sessions.length).to.be.greaterThan(1);
      expect(sessions.map((session) => session.isCurrent)).to.deep.equal(
        sessions.map((_session, index) => index === 0),
      );
    });
  });
});
