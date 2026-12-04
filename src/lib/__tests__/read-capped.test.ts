/**
 * @jest-environment node
 */

import { readCapped, readCappedBytes } from "@/lib/read-capped";

// The telemetry intake's own suite covers a `Request`. These are the `Response` cases the proxy
// reads a backend error body through (ADR-0034).
describe("readCapped, on a Response", () => {
  it("returns the whole body when it is within the cap", async () => {
    await expect(readCapped(new Response('{"message":"x"}'), 64)).resolves.toBe('{"message":"x"}');
  });

  it("returns null once the streamed body passes the cap", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(40));
        controller.enqueue(new Uint8Array(40));
        controller.close();
      },
    });

    await expect(readCapped(new Response(stream), 64)).resolves.toBeNull();
  });

  it("returns null on a declared length over the cap without reading the body", async () => {
    const response = new Response("short", { headers: { "content-length": "1000" } });

    await expect(readCapped(response, 64)).resolves.toBeNull();
  });

  it("returns an empty string for a response with no body", async () => {
    await expect(readCapped(new Response(null, { status: 404 }), 64)).resolves.toBe("");
  });
});

// The API proxy forwards a request body through this, so it must come back undecoded (ADR-0055).
describe("readCappedBytes, on a Request", () => {
  const post = (body: BodyInit | null, headers: Record<string, string> = {}) =>
    new Request("http://localhost/x", { method: "POST", body, headers });

  it("returns the body's bytes unchanged when they are within the cap", async () => {
    const bytes = new Uint8Array([0xff, 0x7b, 0xc3]);

    const read = await readCappedBytes(post(bytes), 3);

    expect(Array.from(read ?? [])).toEqual([0xff, 0x7b, 0xc3]);
  });

  it("joins a body streamed in several chunks", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2]));
        controller.enqueue(new Uint8Array([3]));
        controller.close();
      },
    });
    const request = new Request("http://localhost/x", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit);

    const read = await readCappedBytes(request, 3);

    expect(Array.from(read ?? [])).toEqual([1, 2, 3]);
  });

  it("returns null once the streamed body passes the cap", async () => {
    await expect(readCappedBytes(post(new Uint8Array(65)), 64)).resolves.toBeNull();
  });

  it("returns null on a declared length over the cap", async () => {
    await expect(
      readCappedBytes(post("short", { "content-length": "1000" }), 64),
    ).resolves.toBeNull();
  });

  it("returns no bytes for a request with no body", async () => {
    const read = await readCappedBytes(post(null), 64);

    expect(read?.byteLength).toBe(0);
  });
});
