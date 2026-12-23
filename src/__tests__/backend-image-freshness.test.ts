/**
 * @jest-environment node
 *
 * The module runs on Cypress's Node side.
 */

import type * as BackendImage from "../../cypress/support/backend-image";
import { assessBackendFreshness, isCommitSha } from "../../cypress/support/backend-image";

// The stack preflight's verdict on the backend image (register row F-51): the decision, and which
// question the check asks when the run names the commit it built (#319). The calls to Docker are
// not tested here. Jest ignores `cypress/`, so the test sits here.

const CREATED = "2026-10-13T13:08:08.000Z";
const SECOND = "fix(auth): two";
const commit = (subject: string) => ({ sha: "324fb19", date: "2026-10-17T19:46:35Z", subject });

describe("assessBackendFreshness", () => {
  it("passes an image with no backend commit after it", () => {
    expect(
      assessBackendFreshness({ createdAt: CREATED, commits: [], allowStale: false }),
    ).toMatchObject({ status: "fresh" });
  });

  it("fails an older image, naming the count, the commits and the rebuild", () => {
    const result = assessBackendFreshness({
      createdAt: CREATED,
      commits: [commit("fix(deps): one"), commit(SECOND)],
      allowStale: false,
    });

    expect(result.status).toBe("stale");
    expect(result.message).toContain("2 commits");
    expect(result.message).toContain(CREATED);
    expect(result.message).toContain(SECOND);
    expect(result.message).toContain("up -d --build mailpit app");
    expect(result.message).toContain("E2E_ALLOW_STALE_BACKEND=1");
  });

  it("lists at most five commits", () => {
    const commits = Array.from({ length: 7 }, (_, i) => commit(`fix: number ${i}`));
    const { message } = assessBackendFreshness({ createdAt: CREATED, commits, allowStale: false });

    expect(message).toContain("7 commits");
    expect(message).toContain("fix: number 4");
    expect(message).not.toContain("fix: number 5");
  });

  it("lets an older image through when the run allows it, and says so", () => {
    const result = assessBackendFreshness({
      createdAt: CREATED,
      commits: [commit("fix: one")],
      allowStale: true,
    });

    expect(result.status).toBe("allowed");
    expect(result.message).toMatch(/E2E_ALLOW_STALE_BACKEND/);
  });

  it("reports the check as not run when the image's age is unknown", () => {
    const result = assessBackendFreshness({
      createdAt: null,
      commits: [],
      allowStale: false,
      reason: "no container named node_app",
    });

    expect(result.status).toBe("unknown");
    expect(result.message).toContain("no container named node_app");
  });

  describe("by commit, when the image names one (row F-61)", () => {
    const RELEASE = "cb2553101d80f142c08b601341f50d235bd1b3f9";

    it("passes an image that has every commit on backend dev, naming it", () => {
      const result = assessBackendFreshness({
        createdAt: null,
        commits: [],
        allowStale: false,
        release: RELEASE,
      });

      expect(result.status).toBe("fresh");
      expect(result.message).toContain("built from cb25531");
    });

    it("fails an image that lacks commits on backend dev, listing them", () => {
      const result = assessBackendFreshness({
        createdAt: null,
        commits: [commit("fix(api): one"), commit(SECOND)],
        allowStale: false,
        release: RELEASE,
      });

      expect(result.status).toBe("stale");
      expect(result.message).toContain("built from cb25531; backend dev has 2 commits it lacks");
      expect(result.message).toContain(SECOND);
      expect(result.message).toContain("APP_RELEASE=$(git -C ../lakira-backend rev-parse HEAD)");
    });
  });

  it("says why a date check could not go by commit", () => {
    const { message } = assessBackendFreshness({
      createdAt: CREATED,
      commits: [],
      allowStale: false,
      dateNote: 'Checked by date: the backend reports no commit (release "unknown").',
    });

    expect(message).toContain("after backend dev");
    expect(message).toContain('release "unknown"');
  });
});

describe("isCommitSha", () => {
  it("accepts a full and a short commit hash", () => {
    expect(isCommitSha("cb2553101d80f142c08b601341f50d235bd1b3f9")).toBe(true);
    expect(isCommitSha("cb25531")).toBe(true);
  });

  it("rejects what an image built without APP_RELEASE reports", () => {
    expect(isCommitSha("unknown")).toBe(false);
    expect(isCommitSha("")).toBe(false);
    expect(isCommitSha(null)).toBe(false);
  });
});

describe("backendFreshness, when backend dev moves while the run builds (#319)", () => {
  const BUILT = "8e53b6028c475fc5891a3071b853de95ce66f974";
  const OTHER = "cb2553101d80f142c08b601341f50d235bd1b3f9";
  const BACKEND_URL = "http://backend.test/api/v1";
  const GITHUB = "https://api.github.com/";

  const realFetch = global.fetch;
  const fetchMock = jest.fn<Promise<Response>, [string]>();

  /** `/health` reports `release`; GitHub says `dev` has one commit that release lacks. */
  const serve = (release: unknown) => {
    fetchMock.mockImplementation((url) =>
      Promise.resolve(
        url.startsWith(GITHUB)
          ? Response.json({
              ahead_by: 1,
              commits: [
                {
                  sha: "f00dfeed",
                  commit: { committer: { date: "2026-12-23T11:16:44Z" }, message: "docs: moved" },
                },
              ],
            })
          : Response.json({ status: "ok", release }),
      ),
    );
  };

  /** The check answers once per process, so each case loads the module afresh. */
  const check = (expected?: string) => {
    let mod!: typeof BackendImage;
    jest.isolateModules(() => {
      mod = require("../../cypress/support/backend-image") as typeof BackendImage;
    });
    return mod.backendFreshness("node_app", false, BACKEND_URL, expected);
  };

  const askedGitHub = () => fetchMock.mock.calls.some(([url]) => url.startsWith(GITHUB));

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = realFetch;
  });

  it("passes the commit the run built, without asking what dev holds now", async () => {
    serve(BUILT);

    const result = await check(BUILT);

    expect(result.status).toBe("fresh");
    expect(result.message).toContain("8e53b60");
    expect(askedGitHub()).toBe(false);
  });

  it("fails a backend built from another commit, naming both", async () => {
    serve(OTHER);

    const result = await check(BUILT);

    expect(result.status).toBe("stale");
    expect(result.message).toContain(BUILT);
    expect(result.message).toContain(OTHER);
    expect(result.message).toContain("E2E_EXPECTED_BACKEND_COMMIT");
  });

  it.each([["unknown"], [undefined]])(
    "fails a backend that reports release %p",
    async (release) => {
      serve(release);

      expect((await check(BUILT)).status).toBe("stale");
      expect(askedGitHub()).toBe(false);
    },
  );

  it.each([[undefined], [""]])(
    "still asks GitHub when the run names no commit (%p)",
    async (unset) => {
      serve(BUILT);

      const result = await check(unset);

      expect(askedGitHub()).toBe(true);
      expect(result.status).toBe("stale");
      expect(result.message).toContain("backend dev has 1 commits it lacks");
    },
  );
});
