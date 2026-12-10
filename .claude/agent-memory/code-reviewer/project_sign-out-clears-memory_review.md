---
name: sign-out-clears-memory-review
description: Approve w/ warnings on fix/264-sign-out-clears-memory; heuristics on clearing a cache under mounted observers and on bfcache claims
metadata:
  type: project
---

Verdict: approve with warnings, branch fix/264-sign-out-clears-memory (S-19, query-cache clear plus full document load on sign-out).

**How to apply:** When a change empties a TanStack cache (`clear()`, `removeQueries`) while observers are still mounted, read `queryObserver.js` `setOptions` before accepting "nothing refetches": any re-render of a component that owns a `useQuery` rebuilds the removed key and fetches it, and the mutation's own success state is such a re-render. Check whether the sign-out host component also owns a query (the account page does), and whether the integration test's MSW handlers would silently answer that stray request; a green suite then proves nothing about it. For "Back must not show the account" claims, ask what the e2e browser does with bfcache (automation usually disables it), and whether the document response carries a header that opts out; a test that passes because Back re-requests the page cannot see a frozen restore. When a toast or notice moves across a full document load, confirm the carrying parameter is a fixed flag read by equality, then check the receiver strips it and that every suite asserting the old in-page toast (csp-stack, stack) still holds against the new timing.
