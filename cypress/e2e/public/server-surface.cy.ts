// What the server tells a stranger about itself (audit 2026-11-28, S-29 and S-31, #254).
// Response headers are only visible on a real response, so these read them from the running app.

const POWERED_BY = "x-powered-by";

describe("Server surface", () => {
  for (const path of ["/", "/login"]) {
    it(`sends no X-Powered-By header on ${path}`, () => {
      cy.request(path).its("headers").should("not.have.property", POWERED_BY);
    });
  }

  it("sends no X-Powered-By header on a missing page", () => {
    cy.request({ url: "/no-such-page", failOnStatusCode: false }).then((response) => {
      expect(response.status).to.eq(404);
      expect(response.headers).to.not.have.property(POWERED_BY);
    });
  });

  it("publishes security.txt as plain text with a contact", () => {
    cy.request("/.well-known/security.txt").then((response) => {
      expect(response.status).to.eq(200);
      expect(String(response.headers["content-type"])).to.match(/^text\/plain/);
      expect(String(response.body)).to.match(/^Contact: https:\/\//m);
    });
  });
});
