import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac, randomUUID } from "node:crypto";

import { SESSION_COOKIE_NAME } from "@/constants/app";
import { getLogActorKey, LOG_ACTOR_KEY_MIN_LENGTH } from "@/lib/env";
import { decodeJwtPayload } from "@/lib/jwt";
import type { LogContextFields } from "@/lib/logger";
import { LOG_CONTEXT_SLOT, logger } from "@/lib/logger";

/**
 * Who a request was for and which request it was, on every line it logs
 * (audit 2026-11-28, S-24; #270; kit `security-logging`, D-03 and D-04).
 *
 * Every route handler under `src/app/api` runs through {@link withLogContext},
 * so each line it writes, and each line written by code it awaits (the refresh
 * code, say), carries:
 *
 * - `actor`: HMAC-SHA256 of the session token's `id` claim under
 *   `LOG_ACTOR_KEY`, cut to 16 hex characters. Never the email, never the id.
 *   Keyed because the ids are not secret: any member of an organization can
 *   list its members' ids with their emails. It is the user the token *claims*;
 *   this server does not verify the signature, the backend does.
 * - `requestId`: for the routes that call the backend, a UUID minted here and
 *   sent upstream as `x-request-id`, which the backend writes on its own lines.
 *
 * Node only. `src/lib/logger.ts` reads the store through {@link LOG_CONTEXT_SLOT}
 * so that it can stay free of `node:` imports.
 */

/** The header the backend honours as a request's id (lakira-backend ADR-0080). */
export const REQUEST_ID_HEADER = "x-request-id";

/** 64 bits: no collision in any user count this app will see, short to read. */
const ACTOR_LENGTH = 16;

type Store = LogContextFields;

type StoreRegistry = { [LOG_CONTEXT_SLOT]?: AsyncLocalStorage<Store> };

const registry = globalThis as StoreRegistry;

/** One store for every copy of this module; see `LOG_CONTEXT_SLOT`. */
const storage: AsyncLocalStorage<Store> = (registry[LOG_CONTEXT_SLOT] ??=
  new AsyncLocalStorage<Store>());

/**
 * The actor for a session token, or `undefined` without a token, a usable
 * `id` claim, or a valid key.
 */
export const actorFor = (token: string | null | undefined): string | undefined => {
  if (!token) return undefined;
  const key = getLogActorKey();
  if (!key) return undefined;
  const id = decodeJwtPayload(token)?.id;
  if (typeof id !== "string" || id === "") return undefined;
  return createHmac("sha256", key).update(id).digest("hex").slice(0, ACTOR_LENGTH);
};

/**
 * One cookie's value from a `Cookie` header, or `null`, read exactly as Next's
 * `request.cookies` reads it: the proxy forwards that value, so the actor must
 * be computed from the same one. Pairs split at a semicolon and the spaces
 * after it, a value is percent-decoded and skipped when it does not decode, and the last pair of a
 * name wins. A parser that took the first duplicate would let a caller send a
 * forged token naming someone else before their own, which the backend then
 * accepts, and one that did not decode would let a caller strip their actor
 * with one encoded character. `src/lib/__tests__/log-context.test.ts` compares
 * the two on such headers, so a Next upgrade that changes its parser fails there.
 */
export const readCookie = (header: string | null, name: string): string | null => {
  if (!header) return null;
  let value: string | null = null;
  for (const pair of header.split(/; */)) {
    if (!pair) continue;
    const separator = pair.indexOf("=");
    if (separator === -1) {
      if (pair === name) value = "true";
      continue;
    }
    if (pair.slice(0, separator) !== name) continue;
    try {
      value = decodeURIComponent(pair.slice(separator + 1));
    } catch {
      // Skipped, as Next skips it: the previous pair of the name stands.
    }
  }
  return value;
};

/** The actor for a request, from its `Cookie` header. */
export const actorForCookieHeader = (header: string | null | undefined): string | undefined =>
  actorFor(readCookie(header ?? null, SESSION_COOKIE_NAME));

/** Run `fn` with these fields on every line it logs. For handlers and tests. */
export const runWithLogContext = <T>(fields: LogContextFields, fn: () => T): T =>
  storage.run({ ...fields }, fn);

type WithLogContextOptions = {
  /** Mint a request id: the route calls the backend and sends it upstream. */
  mintRequestId?: boolean;
  /**
   * Take the actor from the session cookie. `false` where nothing will check
   * the token: a route that never sends it to the backend would let anyone who
   * knows a user's id write lines in that user's name, with no record to
   * disprove them (kit `security-logging`, D-05).
   */
  actor?: boolean;
};

/**
 * Wrap a route handler so it runs in a log context built from its request.
 * Every route handler under `src/app/api` is exported through this, and
 * `src/__tests__/route-handlers-log-context.test.ts` fails for one that is not.
 */
export const withLogContext =
  <Req extends Request, Rest extends unknown[], Res>(
    handler: (request: Req, ...rest: Rest) => Res,
    { mintRequestId = false, actor: takeActor = true }: WithLogContextOptions = {},
  ) =>
  (request: Req, ...rest: Rest): Res => {
    const fields: LogContextFields = {};
    const actor = takeActor ? actorForCookieHeader(request.headers.get("cookie")) : undefined;
    if (actor) fields.actor = actor;
    if (mintRequestId) fields.requestId = randomUUID();
    return runWithLogContext(fields, () => handler(request, ...rest));
  };

/**
 * Point the context at a session this request has just issued, so the lines
 * that follow, `proxy.session.issued` first, name the user who now holds it
 * rather than the cookie the request arrived with. A token with no usable `id`
 * clears the actor rather than leave the previous one in place.
 */
export const setActor = (token: string): void => {
  const store = storage.getStore();
  if (!store) return;
  const actor = actorFor(token);
  if (actor) store.actor = actor;
  else delete store.actor;
};

/**
 * Drop the actor for the rest of this request: the proxy calls it for a public
 * path, where the backend does not check the token it forwards (D-05).
 */
export const clearActor = (): void => {
  const store = storage.getStore();
  if (store) delete store.actor;
};

/** The current request's id, to send upstream as {@link REQUEST_ID_HEADER}. */
export const currentRequestId = (): string | undefined => storage.getStore()?.requestId;

/**
 * Say once, at startup, that log lines will carry no actor. Called from
 * `src/instrumentation.ts`, so a deployment without the key is visible in its
 * first lines rather than only as an absent field.
 */
export const reportLogActorKey = (): void => {
  if (!getLogActorKey()) {
    logger.warn("logging.actor_key_missing", { minLength: LOG_ACTOR_KEY_MIN_LENGTH });
  }
};
