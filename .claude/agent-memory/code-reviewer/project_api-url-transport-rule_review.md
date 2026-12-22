---
name: api-url-transport-rule-review
description: Review of the production-only http-to-private-host rule in getApiBaseUrl (branch feat/268-api-url-transport-rule); approve with warnings
metadata:
  type: project
---

Approve with warnings: feat/268-api-url-transport-rule (issue #268, audit S-22), uncommitted diff.

**How to apply:** For a host allowlist built on `URL.hostname`, do not reason about the forms `URL` normalizes. Run a probe script over a long list of look-alikes (trailing dot, shorthand/hex/octal IPv4, IPv4-mapped IPv6, fullwidth digits, `%2e`) and read what the classifier answers. In this review that showed the classifier fails closed, apart from one legitimate form it refused (a trailing-dot name). Then ask which of those the new tests pin: the cases the probe turned up are the ones a later refactor breaks. For a function that now throws, list every caller and check its catch: a caller that catches into a `warn` ("unreachable") turns a permanent misconfiguration into a quiet line, so only the one caller that logs at `error` makes it visible. A log event named for the old failure ("missing") that now also carries a new failure ("refused") should be checked against the listed docs and the operator's grep, not assumed to fit.
