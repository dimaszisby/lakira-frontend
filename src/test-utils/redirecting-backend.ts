import type { Server } from "http";
import { createServer } from "http";
import type { AddressInfo } from "net";

/**
 * A real HTTP server that answers every request under `/api/v1/` with a 307 to
 * `/elsewhere` on the same server, and records the path of every request it
 * receives. For proving that a server-side `fetch` does not follow a redirect
 * (S-23, #269): a mocked `fetch` cannot show that, because following is done
 * inside the real one.
 *
 * Node test environment only.
 */
export type RedirectingBackend = {
  /** The base URL to hand the code under test, like `getApiBaseUrl()`. */
  apiBaseUrl: string;
  /** Every path requested so far, in order. */
  requests: string[];
  /** The path the redirect points at; nothing should ever request it. */
  location: string;
  close: () => Promise<void>;
};

const LOCATION = "/elsewhere";

export const startRedirectingBackend = async (): Promise<RedirectingBackend> => {
  const requests: string[] = [];
  const server: Server = createServer((request, response) => {
    requests.push(request.url ?? "");
    // Drain the body so the connection is reusable.
    request.resume();
    if (request.url?.startsWith("/api/v1/")) {
      response.writeHead(307, { Location: LOCATION });
      response.end();
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end("{}");
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    apiBaseUrl: `http://127.0.0.1:${port}/api/v1`,
    requests,
    location: LOCATION,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
};
