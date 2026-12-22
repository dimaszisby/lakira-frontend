---
name: advisory-time-frames-data-classification-review
description: Review of docs-only branch docs/271-advisory-time-frames-and-data-classification (SECURITY.md advisory table, ADR-0067, data-classification.md); request changes on stale factual claims
metadata:
  type: project
---

Verdict: request changes (one-line fixes, no CRITICAL), branch `docs/271-advisory-time-frames-and-data-classification`, issue #271.

**How to apply:** A new "what we hold and where" inventory doc is a set of factual claims, so check each row against the code that produces it, not against the sibling doc that already describes it. Three habits caught the errors here. First, for every "not yet" or "does not carry" sentence, grep the remediation tracker and the code for the finding it cites: a finding marked Fixed makes the sentence false, and the rules file beside it may say the opposite. Second, for every storage key listed, grep for a call site of the code that writes it, since an exported hook with no caller means the key is never written. Third, for every duration, read the query's own options before assuming the library default, and look for a second in-memory copy (an atom mirroring a query) that the table omits. Also compare a doc's own definitions with its rows: a "Secret: never readable by page script" level and a password row held in form state contradict each other. For a "never logged" claim, check the dev-only `console.error` paths too, and name the layer (production, server) the claim holds in. In a deadline policy, ask what happens when the gate stays red during a paused clock, and which date the review date is counted from.
