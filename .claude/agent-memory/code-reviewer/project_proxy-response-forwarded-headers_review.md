---
name: proxy-response-forwarded-headers-review
description: Approve w/ warnings on fix/255-proxy-response-and-forwarded-headers (S-26/27/28); a header derived from config needs a throw check and a test that varies the config
metadata:
  type: project
---

Approve with warnings: branch `fix/255-proxy-response-and-forwarded-headers`, issue #255 (uncommitted diff reviewed).

**How to apply:** When a change makes a request path read a value derived from configuration (here `new URL(resolveAppOrigin())`), do two probes before approving. First, feed the parser malformed values and see whether it throws: a helper that was safe for its old callers (a robots file) can sit outside any try/catch in a handler that every request passes through, and one bad build-time value then fails all of them. Second, read the test's mock of that config: if the mock returns one fixed value, a hardcoded constant passes every assertion, so ask for a second case where the config says the other branch. Also check which other values the config legitimately takes (the Dockerfile accepts `http://` for the app URL), since a security header now derived from it silently changes what the downstream check sees. When a change replaces a response-writing call across a route, grep for the rest of the response-producing calls in sibling routes (here `revive` already sets its own `no-store`), and judge scope by what the issue names rather than what is left over.
