import { isCrossOriginUnsafeRequest, isFromAnotherSite } from "../request-origin";

const HOST = "app.test";
const SITE = "sec-fetch-site";
const CROSS_SITE = "cross-site";
const FOREIGN = "https://other.test";

const headers = (values: Record<string, string>) => new Headers({ host: HOST, ...values });

describe("isCrossOriginUnsafeRequest", () => {
  describe("a safe method", () => {
    it.each(["GET", "HEAD", "OPTIONS"])("%s is never refused, whatever it carries", (method) => {
      expect(
        isCrossOriginUnsafeRequest(method, headers({ [SITE]: CROSS_SITE, origin: FOREIGN })),
      ).toBe(false);
    });
  });

  describe.each(["POST", "PUT", "PATCH", "DELETE"])("%s", (method) => {
    describe("with Sec-Fetch-Site", () => {
      it.each([
        ["same-origin", false],
        ["none", false],
        ["same-site", true],
        ["cross-site", true],
        ["an unknown value", true],
      ])("%s is refused: %s", (site, refused) => {
        expect(isCrossOriginUnsafeRequest(method, headers({ [SITE]: site }))).toBe(refused);
      });

      it("decides on it, not on a matching Origin beside it", () => {
        expect(
          isCrossOriginUnsafeRequest(
            method,
            headers({ [SITE]: CROSS_SITE, origin: `https://${HOST}` }),
          ),
        ).toBe(true);
      });
    });

    describe("with Origin and no Sec-Fetch-Site", () => {
      it.each([
        ["its host is the request's own", HOST, `https://${HOST}`],
        ["it names the default port, which a Host leaves out", HOST, `https://${HOST}:443`],
        ["the Host is sent in capitals", "APP.test", `https://${HOST}`],
        ["the host is an IPv6 address", "[::1]:3000", "http://[::1]:3000"],
      ])("passes an origin when %s", (_label, host, origin) => {
        expect(isCrossOriginUnsafeRequest(method, new Headers({ host, origin }))).toBe(false);
      });

      it.each([
        ["another host", FOREIGN],
        ["a sibling subdomain", `https://sub.${HOST}`],
        ["the same host on another port", `https://${HOST}:8443`],
        ["null", "null"],
        ["a value that is not a URL", "not a url"],
      ])("refuses %s", (_label, origin) => {
        expect(isCrossOriginUnsafeRequest(method, headers({ origin }))).toBe(true);
      });

      it("refuses when the request has no Host to compare with", () => {
        expect(isCrossOriginUnsafeRequest(method, new Headers({ origin: `https://${HOST}` }))).toBe(
          true,
        );
      });
    });

    it("passes a request with neither header, which no browser sends", () => {
      expect(isCrossOriginUnsafeRequest(method, headers({}))).toBe(false);
    });
  });

  it("reads the method case-insensitively", () => {
    expect(isCrossOriginUnsafeRequest("post", headers({ [SITE]: CROSS_SITE }))).toBe(true);
  });
});

describe("isFromAnotherSite", () => {
  it.each([
    [CROSS_SITE, true],
    ["same-site", true],
    ["an unknown value", true],
    ["same-origin", false],
    ["none", false],
  ])("Sec-Fetch-Site %s: %s", (site, expected) => {
    expect(isFromAnotherSite(new Headers({ [SITE]: site }))).toBe(expected);
  });

  it("is false without Sec-Fetch-Site, whatever Origin says", () => {
    expect(isFromAnotherSite(new Headers({ origin: FOREIGN }))).toBe(false);
  });
});
