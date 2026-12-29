// A phone's screen hides what sticks out at its side, so these measure every element (#328, #333).

const MARGIN = 16;

/**
 * Inside a box that scrolls sideways, such as the row of sort chips, where reaching past the edge is
 * meant. A box that only clips does not count: what it hides cannot be reached.
 */
const isInScroller = (element: Element, main: Element): boolean => {
  for (let box = element.parentElement; box && box !== main; box = box.parentElement) {
    if (["auto", "scroll"].includes(getComputedStyle(box).overflowX)) return true;
  }
  return false;
};

/** What comes closer to a side of the screen than the margin, for a failure message that says so. */
const tooClose = (main: HTMLElement): string[] => {
  const screen = main.ownerDocument.documentElement.clientWidth;
  return [...main.querySelectorAll("*")].flatMap((element) => {
    const { left, right, width, height } = element.getBoundingClientRect();
    // Screen-reader text is a 1 px box, and an icon's shapes are its own business.
    if (width <= 1 || height <= 1 || element.parentElement?.closest("svg")) return [];
    if (left >= MARGIN - 0.5 && right <= screen - MARGIN + 0.5) return [];
    if (isInScroller(element, main)) return [];
    const name = element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 30);
    return [`${element.tagName.toLowerCase()} "${name}" from ${left} to ${right} of ${screen}`];
  });
};

/** Everything on the page is at least the margin away from both sides of the screen. */
export const shouldKeepTheMargin = () =>
  cy.get("main").should(($main) => {
    // Joined, because the message for an array gives only its length.
    expect(tooClose($main[0]).join("; "), "elements closer than 16 px to a side").to.equal("");
  });

/** Text can run out of its box without moving the box's sides, so this asks for the text's width. */
export const shouldHoldItsText = (selector: string) =>
  cy.get(selector).should(($elements) => {
    $elements.each((_index, { scrollWidth, clientWidth, textContent }) => {
      expect(scrollWidth, `width of "${textContent}"`).to.be.at.most(clientWidth);
    });
  });
