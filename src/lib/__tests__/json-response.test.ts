/**
 * @jest-environment node
 */

import { JSON_CONTENT_TYPE, jsonResponse, NO_STORE } from "../json-response";

describe("jsonResponse", () => {
  it("names the charset and forbids storing, keeping the status and the body", async () => {
    const response = jsonResponse({ ok: true }, 418);

    expect(response.status).toBe(418);
    expect(response.headers.get("content-type")).toBe(JSON_CONTENT_TYPE);
    expect(response.headers.get("cache-control")).toBe(NO_STORE);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

  it("answers 200 when no status is given", () => {
    expect(jsonResponse({}).status).toBe(200);
  });
});
