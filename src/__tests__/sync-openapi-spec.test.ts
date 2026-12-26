/**
 * @jest-environment node
 */

import { execFile } from "child_process";
import { readFileSync } from "fs";
import type { ServerResponse } from "http";
import { createServer } from "http";
import type { AddressInfo } from "net";
import path from "path";

/**
 * `npm run api:spec:check`, as CI runs it, against a local server in the place of GitHub's file
 * server. That one refused a single request on 2026-12-25, and the check failed a pull request whose
 * snapshot was in sync (#377). How often it asks again is in `fetch-text.test.ts`.
 */

const ROOT = process.cwd();
const SCRIPT = path.join("scripts", "api", "sync-openapi-spec.mjs");
const SNAPSHOT = readFileSync(
  path.join(ROOT, "docs", "reference", "api", "lakira-backend-openapi.json"),
  "utf8",
);

type Answer = (response: ServerResponse) => void;
const send =
  (status: number, body = ""): Answer =>
  (response) => {
    response.writeHead(status).end(body);
  };
const hangUp: Answer = (response) => {
  response.destroy();
};

/** Runs the check against a server that gives these answers in turn, and then the last one again. */
const runCheck = async (answers: Answer[]) => {
  let requests = 0;
  const server = createServer((_request, response) => {
    answers[Math.min(requests, answers.length - 1)](response);
    requests += 1;
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/openapi.json`;

  const result = await new Promise<{ code: number; output: string }>((resolve) => {
    execFile(
      process.execPath,
      [SCRIPT, "--check"],
      { cwd: ROOT, env: { ...process.env, LAKIRA_OPENAPI_URL: url } },
      (error, stdout, stderr) => {
        resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr });
      },
    );
  });
  await new Promise((resolve) => {
    server.close(resolve);
  });
  return { ...result, requests };
};

describe("npm run api:spec:check", () => {
  it.each([
    ["refuses the first request", send(503)],
    ["drops the first connection", hangUp],
  ])("passes when the server %s and the snapshot is in sync", async (_label, first) => {
    const { code, output, requests } = await runCheck([first, send(200, SNAPSHOT)]);

    expect(output).toContain("OK snapshot is in sync");
    expect(code).toBe(0);
    expect(requests).toBe(2);
  });

  it("fails after one request when the file is not there, and says that it compared nothing", async () => {
    const { code, output, requests } = await runCheck([send(404)]);

    expect(output).toMatch(/FAIL could not fetch .*HTTP 404/);
    expect(output).toContain("Nothing was compared");
    expect(output).not.toContain("out of date");
    expect(code).toBe(1);
    expect(requests).toBe(1);
  });

  it("still fails when the snapshot differs", async () => {
    const changed = JSON.stringify({ ...JSON.parse(SNAPSHOT), paths: { "/new": {} } });
    const { code, output, requests } = await runCheck([send(200, changed)]);

    expect(output).toContain("FAIL OpenAPI snapshot is out of date");
    expect(code).toBe(1);
    expect(requests).toBe(1);
  });
});
