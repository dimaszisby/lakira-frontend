import { waitFor } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";

const ACTIVE = "data-active-item";

/**
 * Presses `key` until `item`, the active item of an Ariakit list or grid, no longer is. The test
 * then checks where the key led.
 *
 * Ariakit learns about its items on the next animation frame, so on a slow machine a press right
 * after they appear moves nowhere (#363). Only a press that did nothing is repeated: one that moves
 * to the wrong place ends the wait, so a disabled item that is not skipped still fails the test.
 */
export const pressUntilItMoves = async (
  user: ReturnType<typeof userEvent.setup>,
  key: string,
  item: HTMLElement,
): Promise<void> => {
  await waitFor(() => expect(item).toHaveAttribute(ACTIVE));
  await waitFor(async () => {
    if (item.hasAttribute(ACTIVE)) await user.keyboard(key);
    expect(item).not.toHaveAttribute(ACTIVE);
  });
};
