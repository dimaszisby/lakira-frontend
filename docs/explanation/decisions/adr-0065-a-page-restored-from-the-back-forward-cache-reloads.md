# ADR-0065 - A signed-in page restored from the back-forward cache reloads

- **Status:** Accepted
- **Date:** 2026-12-14
- **Related:** ADR-0020 (a full document load drops every client cache, which sign-out reuses)
- **Origin:** issue #286; security audit 2026-11-28, S-19 (ASVS 5.0.0 14.3.1, CWE-613), the
  residue left by #264 and named in PR #283's review

---

## Context

Sign-out clears the query cache and loads `/login?signedOut=1` as a new document (#264), so
nothing of the account stays in the page's memory. A browser's back-forward cache can still keep
the signed-in document it left, frozen, and show it again on Back without a request.

Every signed-in page already carries
`Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`. `(app)/layout.tsx`
reads `cookies()`, so each one renders per request, and Next 16 sends that header for such a page
(`getCacheControlHeader` in `next/dist/server/lib/cache-control.js`). Nothing in `src/proxy.ts` or
`next.config.ts` overrides it. The header does not keep a page out of the back-forward cache
everywhere:

- **Chrome** stores `no-store` pages since its 2025 rollout. It evicts one when a cookie changes,
  which sign-out does, or when the page fetched a `no-store` response, and keeps one for at most
  3 minutes.
- **Safari** stores HTTPS `no-store` pages and does not evict on a cookie change. WebKit's
  maintainers hold that `Cache-Control` governs the HTTP cache, not the back-forward cache (WebKit
  bug 214361, closed as correct).

Cypress runs with the back-forward cache off, so the stack suite proves only that Back requests the
page again.

## Decision

The signed-in shell (`AppShell`, through `useReloadOnBackForwardRestore`) listens for the page
transition events:

- On `pagehide` with `persisted` set, it hides the document root, so the copy the browser stores
  shows nothing.
- On `pageshow` with `persisted` set, it reloads the page. The reload passes the session gate in
  `src/proxy.ts`: a signed-out visitor is sent to `/login`, anyone else gets the page rendered
  afresh.

The `no-store` header Next sends stays as it is. No response header changes.

## Options considered

- **The header alone.** Already sent, and enough in Chrome after a sign-out, but Safari ignores it
  for the back-forward cache, and Chrome's protection rests on an eviction rule it may change.
- **Reload without hiding.** Safari would show the frozen page, account and all, for as long as the
  reload takes.
- **An `unload` listener, which keeps a page out of the cache.** Deprecated, and Chrome is
  removing it.
- **Check the session before reloading.** The session cookie is `HttpOnly`; asking the server costs
  a round trip that the reload makes anyway.

## Consequences

- No signed-in page is shown from the back-forward cache, in any browser that fires `pageshow`.
  Back and Forward between signed-in pages reload them, signed out or not. They were `no-store`
  already, so the only speed lost is Chrome's restore within its 3-minute window.
- Public pages do not render `AppShell`, so the handler leaves them alone. They are `no-store`
  too, because the CSP nonce renders every page per request (ADR-0026), and each browser treats
  them as its rule above says.
- A unit test drives the events (`useReloadOnBackForwardRestore.test.ts`), and `AppShell.int.test.tsx`
  proves the wiring. No automated suite runs a real back-forward cache; PR for #286 reports a manual
  check in Chrome and Safari.
- Safari's swipe-back gesture previews a screenshot taken before the page was hidden. It is an
  image, gone once the navigation commits and the reload starts.

## References

- `src/app/(app)/_components/useReloadOnBackForwardRestore.ts`
- Chrome: "Enabling bfcache for Cache-Control: no-store",
  https://developer.chrome.com/docs/web-platform/bfcache-ccns
- WebKit bug 214361, "Back cache ignores cache-control: no-cache no-store",
  https://bugs.webkit.org/show_bug.cgi?id=214361
