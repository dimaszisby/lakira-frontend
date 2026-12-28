// A change whose answer comes only when the test says so, for what happens to a user who has left by then
// (#420, #423).

import { REFUSED } from "./focus";

export const CLOSE_MESSAGE = 'button[aria-label="Close message"]';

let answer: (how: "refuse" | "lose") => void = () => {};

/** Presses what sends a change, which waits for `refuse` or `loseConnection`. The backend never gets it. */
export const pressAndHold = (control: () => Cypress.Chainable): void => {
  let sent = 0;
  let isLost = false;
  cy.intercept({ method: /^(POST|PUT|PATCH|DELETE)$/, url: /\/api\/(proxy|auth)\// }, (req) => {
    sent += 1;
    // The browser, not the app, sends a request again when its open connection is cut.
    if (isLost) return req.destroy();
    return new Promise<void>((resolve) => {
      answer = (how) => {
        if (how === "refuse") req.reply(REFUSED);
        else {
          isLost = true;
          req.destroy();
        }
        resolve();
      };
    });
  });
  control().click();
  cy.wrap(null).should(() => expect(sent, "changes sent").to.equal(1));
};

export const refuse = (): void => {
  cy.then(() => answer("refuse"));
};

export const loseConnection = (): void => {
  cy.then(() => answer("lose"));
};

/** An alert with this text, in the page or in the message on top of it. */
export const message = (text: string) => cy.contains('[role="alert"]', text);

/** After a visit a button is on the screen before it works. React marks it when it does. */
export const pressWhenReady = (find: () => Cypress.Chainable<JQuery<HTMLElement>>): void => {
  find().should(($control) => {
    const marks = Object.keys($control[0]).filter((key) => key.startsWith("__reactProps"));
    expect(marks, "React has taken the page over").to.have.length(1);
  });
  find().click();
};

/** The message and its button are on the screen from side to side. */
export const checkMessageFits = (width: number): void => {
  cy.get(CLOSE_MESSAGE)
    .parent()
    .should(($card) => {
      const { left, right } = $card[0].getBoundingClientRect();
      expect(left, "the left side").to.be.at.least(0);
      expect(right, "the right side").to.be.at.most(width);
    });
};
