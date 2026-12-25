export const DIALOG = '[role="dialog"]';

/**
 * Checks that the open dialog has the same gap on both sides of the screen. A dialog made as wide as
 * the screen still starts at the gap, so it runs off the other side (#334, #354).
 */
export const checkDialogGaps = () => {
  cy.get(DIALOG).should(($dialog) => {
    const { left, right } = $dialog[0].getBoundingClientRect();
    const { clientWidth } = $dialog[0].ownerDocument.documentElement;
    expect(left, "the gap on the left").to.be.greaterThan(0);
    expect(clientWidth - right, "the gap on the right").to.be.closeTo(left, 1);
  });
};
