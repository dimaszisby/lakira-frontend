import { act, render, screen } from "@testing-library/react";

import { KeepHeight } from "@/components/ui/KeepHeight";

// jsdom has no layout, so the test says how tall the box is and when that changed. What the browser
// makes of it is in `cypress/e2e/stack/list-keeps-its-place.cy.ts`.
const observers = new Set<() => void>();

class FakeResizeObserver implements ResizeObserver {
  private readonly notify: () => void;

  constructor(callback: ResizeObserverCallback) {
    this.notify = () => callback([], this);
  }

  observe() {
    observers.add(this.notify);
  }

  unobserve() {
    observers.delete(this.notify);
  }

  disconnect() {
    observers.delete(this.notify);
  }
}

const KEPT = "--kept-height";

const list = (isLoading: boolean, text: string) => (
  <KeepHeight isLoading={isLoading}>
    <p>{text}</p>
  </KeepHeight>
);

const boxOf = (text: string) => screen.getByText(text).parentElement as HTMLElement;

const becomes = (box: HTMLElement, height: number) => {
  jest.spyOn(box, "getBoundingClientRect").mockReturnValue({ height } as DOMRect);
  act(() => observers.forEach((notify) => notify()));
};

describe("KeepHeight", () => {
  const original = globalThis.ResizeObserver;

  beforeEach(() => {
    globalThis.ResizeObserver = FakeResizeObserver;
  });

  afterEach(() => {
    globalThis.ResizeObserver = original;
    observers.clear();
    jest.restoreAllMocks();
  });

  it("keeps no height when nothing was shown before", () => {
    render(list(true, "grey rows"));

    const box = boxOf("grey rows");
    becomes(box, 64);

    expect(box.style.getPropertyValue(KEPT)).toBe("");
  });

  it("keeps the height of what it showed until the answer is in", () => {
    const { rerender } = render(list(false, "nothing found"));
    const box = boxOf("nothing found");
    becomes(box, 352);
    expect(box.style.getPropertyValue(KEPT)).toBe("");

    rerender(list(true, "grey rows"));
    expect(boxOf("grey rows")).toBe(box);
    expect(box.style.getPropertyValue(KEPT)).toBe("352px");

    rerender(list(false, "one row"));
    expect(box.style.getPropertyValue(KEPT)).toBe("");
  });

  it("keeps the latest height when it changed while it was shown", () => {
    const { rerender } = render(list(false, "rows"));
    const box = boxOf("rows");
    becomes(box, 352);
    becomes(box, 480.5);

    rerender(list(true, "grey rows"));

    expect(box.style.getPropertyValue(KEPT)).toBe("480.5px");
  });
});
