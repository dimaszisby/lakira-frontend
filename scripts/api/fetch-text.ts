/**
 * Downloads a text file from a server that is now and then too busy: GitHub's file server refused a
 * single request on 2026-12-25, which failed the contract check of a pull request (#377).
 *
 * A TypeScript file of its own, because Jest cannot load the `.mjs` script that uses it.
 */

/** The waits between the tries, so there is one try more than there are waits. */
const WAITS_MS = [1_000, 3_000, 10_000];

/** For one try, the download included. Without it, a server that stays silent holds the job. */
const TIME_LIMIT_MS = 15_000;

type Options = {
  waits?: readonly number[];
  onRetry?: (error: unknown, wait: number) => void;
};

type Attempt = { text: string } | { error: unknown; isTemporary: boolean };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const attempt = async (url: string): Promise<Attempt> => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIME_LIMIT_MS) });
    if (response.ok) return { text: await response.text() };

    const { status, statusText } = response;
    await response.body?.cancel();
    return {
      error: new Error(`HTTP ${status} ${statusText}`.trim()),
      isTemporary: status === 408 || status === 429 || status >= 500,
    };
  } catch (error) {
    // No connection, no answer in time, or a download that broke off.
    return { error, isTemporary: true };
  }
};

/** The file's text. Asks again when that may help, and throws the last failure when it did not. */
export const fetchText = async (
  url: string,
  { waits = WAITS_MS, onRetry }: Options = {},
): Promise<string> => {
  for (const wait of waits) {
    const result = await attempt(url);
    if ("text" in result) return result.text;
    if (!result.isTemporary) throw result.error;

    onRetry?.(result.error, wait);
    await sleep(wait);
  }

  const last = await attempt(url);
  if ("text" in last) return last.text;
  throw last.error;
};
