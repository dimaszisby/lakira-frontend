// The keyboard's place while a form saves (#385, ADR-0081). jsdom keeps the focus on a control that
// becomes `disabled` and a browser does not, so only these suites can see it lost.

import type { CyHttpMessages } from "cypress/types/net-stubbing";

export const REFUSAL = "Not now";
export const REFUSED = { statusCode: 400, body: { status: "error", message: REFUSAL } };

/** A button that is working, whichever way it is switched off. */
export const BUSY = ':disabled, [aria-busy="true"]';

/** Works what has the focus. Neither `cy.press` nor `type("{enter}")` presses a plain button. */
export const pressEnter = (): void => {
  cy.focused().then(($focused) => {
    if ($focused.is("button")) cy.wrap($focused).click();
    else cy.wrap($focused).type("{enter}");
  });
};

let refuse: ((status?: number) => void) | undefined;

/** Less than the 4 seconds after which Cypress reports the held request, not the check that failed. */
const HOLD_LIMIT_MS = 3000;

/** Holds a request until `refuseHeld`, so that a slow computer does not miss the moment. */
export const hold = (req: CyHttpMessages.IncomingHttpRequest): Promise<void> =>
  new Promise((resolve) => {
    let isHeld = true;
    refuse = (statusCode = REFUSED.statusCode) => {
      if (isHeld) req.reply({ ...REFUSED, statusCode });
      isHeld = false;
      resolve();
    };
    const giveUp = refuse;
    setTimeout(() => giveUp(), HOLD_LIMIT_MS);
  });

/** Refuses the request that `hold` holds, once it is there. */
export const refuseHeld = (status?: number): void => {
  cy.wrap(null)
    .should(() => expect(refuse, "a held request").to.be.a("function"))
    .then(() => {
      refuse?.(status);
      refuse = undefined;
    });
};

let presses = 0;

/** Holds every change the page sends, for `pressKeepsFocus` to refuse. */
export const holdChanges = (): void => {
  presses = 0;
  refuse = undefined;
  cy.intercept({ method: /^(POST|PUT|PATCH|DELETE)$/, url: /\/api\/(proxy|auth)\// }, hold).as(
    "changes",
  );
};

type Press = {
  /** Where Enter is pressed. */
  on: string;
  /** The button that then works, when Enter is pressed in a field. */
  button?: string;
  /** What has the focus once the request is refused, when that is not `on`. */
  then?: string;
  says?: string;
  /** The status of the refusal, where a 400 means something of its own. */
  status?: number;
};

/**
 * Presses Enter on a control, and again while the request runs. One request is sent, and the focus
 * is on the control all the while. Needs `holdChanges` first, in the same test.
 */
export const pressKeepsFocus = ({
  on,
  button = on,
  then = on,
  says = REFUSAL,
  status,
}: Press): void => {
  presses += 1;
  cy.get(on).focus();
  pressEnter();
  cy.get(button).should("match", BUSY);
  cy.focused().should("match", on);
  pressEnter();

  refuseHeld(status);
  cy.get(button).should("not.match", BUSY);
  // Not `be.visible`: Cypress takes a toast over an open dialog for covered.
  cy.contains(says);
  cy.focused().should("match", then);
  cy.get("@changes.all").should("have.length", presses);
};
