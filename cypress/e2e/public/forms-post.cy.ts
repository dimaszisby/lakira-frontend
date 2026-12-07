/**
 * Every form declares method="post" (ADR-0058). Lint and each form's integration
 * test check the component; the first tests here check the HTML the server
 * actually sends. The last guards the Next behaviour the ADR depends on, that a
 * page answers a urlencoded POST as it does a GET, without reading the body. It
 * passes with or without the attribute, so it is a canary for a Next upgrade,
 * not a proof of the forms.
 */

const PAGES_WITH_A_FORM = ["/login", "/register", "/forgot-password", "/reset-password?token=t"];

describe("A server-rendered form", () => {
  PAGES_WITH_A_FORM.forEach((path) => {
    it(`posts rather than gets on ${path}`, () => {
      cy.request(path).then(({ status, body }) => {
        expect(status).to.eq(200);
        const forms = String(body).match(/<form\b[^>]*>/g) ?? [];
        expect(forms, "forms on the page").to.have.length.greaterThan(0);
        forms.forEach((form) => expect(form).to.match(/\smethod="post"/));
      });
    });
  });

  it("is answered with the page, and the body is not read, when posted", () => {
    const marker = "posted-field-marker";

    cy.request({
      method: "POST",
      url: "/login",
      form: true,
      body: { email: "someone@example.test", password: marker },
    }).then(({ status, body }) => {
      expect(status).to.eq(200);
      expect(String(body)).to.contain("<form");
      expect(String(body)).not.to.contain(marker);
    });
  });
});
