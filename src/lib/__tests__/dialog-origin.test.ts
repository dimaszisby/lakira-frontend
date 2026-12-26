import { isOpenedFromApp } from "../dialog-origin";

const DIALOG = "/metrics/new";
const LIST = "/metrics";

type Before = { address: string; sameDocument: boolean };

/** The pages of this site in the tab, up to the dialog, as the Navigation API lists them. */
const openAfter = (...before: Before[]) => {
  const entries = [...before, { address: DIALOG, sameDocument: true }].map(
    ({ address, sameDocument }, index) => ({
      index,
      url: new URL(address, window.location.origin).href,
      sameDocument,
    }),
  );
  Object.assign(window, {
    navigation: { entries: () => entries, currentEntry: entries[before.length] },
  });
};

/** What a browser without the Navigation API still says: the address the document was loaded at. */
const loadedAt = (...addresses: string[]) => {
  Object.assign(performance, {
    getEntriesByType: () =>
      addresses.map((address) => ({ name: new URL(address, window.location.origin).href })),
  });
};

describe("isOpenedFromApp", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, "navigation");
    Reflect.deleteProperty(performance, "getEntriesByType");
  });

  it.each([LIST, `${LIST}?search=pulse`, "/dashboard", "/metric-categories/c1"])(
    "says yes when the app moved here from %s",
    (address) => {
      openAfter({ address, sameDocument: true });
      expect(isOpenedFromApp(DIALOG)).toBe(true);
    },
  );

  it("says no when nothing of this site is before the dialog", () => {
    openAfter();
    expect(isOpenedFromApp(DIALOG)).toBe(false);
  });

  // The page before is one of the app, but the address was typed over it, so it was unloaded.
  it("says no when the dialog's address was typed over another page", () => {
    openAfter({ address: LIST, sameDocument: false });
    expect(isOpenedFromApp(DIALOG)).toBe(false);
  });

  // Going back would lead to the sign-in page, which sends a signed-in user to the dialog again.
  it.each(["/login?returnUrl=%2Fmetrics%2Fnew", "/register", "/"])(
    "says no when the page before is %s, which needs no session",
    (address) => {
      openAfter({ address: LIST, sameDocument: true }, { address, sameDocument: true });
      expect(isOpenedFromApp(DIALOG)).toBe(false);
    },
  );

  describe("in a browser without the Navigation API", () => {
    it("says no when the document was loaded at the dialog's address", () => {
      loadedAt(`${DIALOG}?from=mail`);
      expect(isOpenedFromApp(DIALOG)).toBe(false);
    });

    it("says yes when the document was loaded at another address", () => {
      loadedAt(LIST);
      expect(isOpenedFromApp(DIALOG)).toBe(true);
    });

    it("says yes when the browser does not say where it was loaded", () => {
      loadedAt();
      expect(isOpenedFromApp(DIALOG)).toBe(true);
    });
  });
});
