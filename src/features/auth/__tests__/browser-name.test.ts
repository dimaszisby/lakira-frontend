import { describeBrowser } from "../browser-name";

const MAC = "Macintosh; Intel Mac OS X 10_15_7";
const WINDOWS = "Windows NT 10.0; Win64; x64";
const LINUX = "X11; Linux x86_64";
const PIXEL = "Linux; Android 16; Pixel 9";
const chromium = (system: string, rest: string) =>
  `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) ${rest}`;
const webkit = (system: string, rest: string) =>
  `Mozilla/5.0 (${system}) AppleWebKit/605.1.15 (KHTML, like Gecko) ${rest}`;
const gecko = (system: string) => `Mozilla/5.0 (${system}; rv:140.0) Gecko/20100101 Firefox/140.0`;
const CHROME = "Chrome/143.0.0.0 Safari/537.36";
const IPHONE = "iPhone; CPU iPhone OS 26_0 like Mac OS X";
const IPAD = "iPad; CPU OS 18_0 like Mac OS X";

describe("describeBrowser", () => {
  // Every Chromium browser also says Chrome and Safari, an iPhone also says Mac OS X, and Android
  // also says Linux, so the order of the checks is what these hold.
  it.each([
    ["Chrome on Mac", chromium(MAC, CHROME)],
    ["Chrome on Windows", chromium(WINDOWS, CHROME)],
    ["Chrome on Linux", chromium(LINUX, CHROME)],
    ["Chrome on ChromeOS", chromium("X11; CrOS x86_64 14541.0.0", CHROME)],
    ["Chrome on Android", chromium(PIXEL, "Chrome/143.0.0.0 Mobile Safari/537.36")],
    ["Chrome on iPhone", webkit(IPHONE, "CriOS/143.0.7499.38 Mobile/15E148 Safari/604.1")],
    ["Edge on Windows", chromium(WINDOWS, "Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0")],
    ["Edge on Android", chromium(PIXEL, "Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0")],
    ["Edge on iPhone", webkit(IPHONE, "Version/26.0 EdgiOS/143.0.0.0 Mobile/15E148 Safari/604.1")],
    ["Opera on Mac", chromium(MAC, "Chrome/143.0.0.0 Safari/537.36 OPR/125.0.0.0")],
    [
      "Samsung Internet on Android",
      chromium(PIXEL, "SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36"),
    ],
    ["Firefox on Mac", gecko("Macintosh; Intel Mac OS X 10.15")],
    ["Firefox on Windows", gecko(WINDOWS)],
    ["Firefox on Linux", gecko(LINUX)],
    ["Firefox on Android", "Mozilla/5.0 (Android 16; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0"],
    ["Firefox on iPhone", webkit(IPHONE, "FxiOS/140.0 Mobile/15E148 Safari/605.1.15")],
    ["Safari on Mac", webkit(MAC, "Version/26.0 Safari/605.1.15")],
    ["Safari on iPhone", webkit(IPHONE, "Version/26.0 Mobile/15E148 Safari/604.1")],
    ["Safari on iPad", webkit(IPAD, "Version/18.0 Mobile/15E148 Safari/604.1")],
  ])("names %s, with nothing more to show", (name, userAgent) => {
    expect(describeBrowser(userAgent)).toEqual({ name, detail: null });
  });

  // The client writes this text, so it never becomes the name: a session could otherwise be listed
  // as whatever its owner chose.
  it.each([
    ["a tool", "curl/8.7.1"],
    ["this server, before ADR-0075", "node"],
    ["a browser on a system it does not know", "Mozilla/5.0 (PlayStation 5) Chrome/143.0.0.0"],
    // Every browser of that family says Safari at the end. Only Safari also says Version.
    ["a Chromium it does not know", chromium(MAC, "HeadlessChrome/143.0.0.0 Safari/537.36")],
    ["a system with a browser it does not know", `Mozilla/5.0 (${MAC}) Something/1.0`],
    ["text that poses as the page", "Your own device, do not end"],
  ])("calls %s unknown, and gives its text as the detail", (_label, userAgent) => {
    expect(describeBrowser(userAgent)).toEqual({ name: "Unknown browser", detail: userAgent });
  });

  it.each([null, "", "   "])("has no detail for %j", (userAgent) => {
    expect(describeBrowser(userAgent)).toEqual({ name: "Unknown browser", detail: null });
  });
});
