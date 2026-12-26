import { holdChanges, pressEnter, pressKeepsFocus } from "../../support/focus";

// WCAG 2.4.3 on the forms of a signed-out user (#385). The signed-in ones are in
// `cypress/e2e/stack/form-focus.cy.ts`.
const SUBMIT = 'form button[type="submit"]';
const PASSWORD = "a-long-password";
const EMAIL = "someone@example.test";

const field = (name: string) => `input[name="${name}"]`;

const LOGIN = { path: "/login", fields: { email: EMAIL, password: PASSWORD } };
const REGISTER = {
  path: "/register",
  fields: {
    username: "someone",
    email: EMAIL,
    password: PASSWORD,
    passwordConfirmation: PASSWORD,
  },
};
const FORGOT = { path: "/forgot-password", fields: { email: EMAIL } };
const RESET = {
  path: "/reset-password?token=t",
  fields: { password: PASSWORD, passwordConfirmation: PASSWORD },
};

const open = ({ path, fields }: { path: string; fields: Record<string, string> }) => {
  cy.visitInTheme(path, "light");
  for (const [name, value] of Object.entries(fields)) cy.get(field(name)).type(value);
};

describe("The focus when a signed-out form is saved", () => {
  for (const form of [LOGIN, REGISTER, FORGOT, RESET]) {
    it(`stays where Enter was pressed when ${form.path} is refused`, () => {
      holdChanges();
      open(form);

      pressKeepsFocus({ on: SUBMIT });
      pressKeepsFocus({ on: field(Object.keys(form.fields)[0]), button: SUBMIT });
    });
  }

  for (const { form, title } of [
    { form: FORGOT, title: "Check your email" },
    { form: RESET, title: "Password updated" },
  ]) {
    it(`goes to what happened when ${form.path} works`, () => {
      cy.intercept("POST", "/api/proxy/auth/**", {
        body: { status: "success", message: "OK", data: { message: "OK" } },
      });
      open(form);

      cy.get(SUBMIT).focus();
      pressEnter();

      cy.focused().should("have.text", title);
    });
  }
});
