/**
 * A short name for the browser behind a session, from the `User-Agent` it sent.
 *
 * The order matters. Every Chromium browser also says Chrome and Safari, an iPhone also says
 * Mac OS X, and Android also says Linux, so the specific ones come first.
 *
 * An iPad can be named a Mac: Safari on iPad says it is one unless the site is asked for as mobile.
 */
const BROWSERS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bEdg(?:A|iOS)?\//, "Edge"],
  [/\bOPR\//, "Opera"],
  [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\b(?:Firefox|FxiOS)\//, "Firefox"],
  [/\b(?:Chrome|CriOS)\//, "Chrome"],
  // Only Safari says Version just before it; a Chromium not listed above must not pass for it.
  [/\bVersion\/\S+ (?:Mobile\/\S+ )?Safari\//, "Safari"],
];

const SYSTEMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\biPhone\b/, "iPhone"],
  [/\biPad\b/, "iPad"],
  [/\bAndroid\b/, "Android"],
  [/\bWindows\b/, "Windows"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\bMacintosh\b/, "Mac"],
  [/\bLinux\b/, "Linux"],
];

const firstMatch = (text: string, names: typeof BROWSERS): string | undefined =>
  names.find(([pattern]) => pattern.test(text))?.[1];

export type BrowserDescription = {
  name: string;
  /** What the browser sent, when it could not be named. The client wrote it: show it as text. */
  detail: string | null;
};

/**
 * The text is whatever the client chose to send, so it becomes a name only when both the browser and
 * the system are known. Anything else is "Unknown browser" with the text beside it, so a session
 * cannot be listed under a name of its owner's choosing.
 */
export const describeBrowser = (userAgent: string | null): BrowserDescription => {
  const text = userAgent?.trim() ?? "";
  const browser = firstMatch(text, BROWSERS);
  const system = firstMatch(text, SYSTEMS);

  return browser && system
    ? { name: `${browser} on ${system}`, detail: null }
    : { name: "Unknown browser", detail: text || null };
};
