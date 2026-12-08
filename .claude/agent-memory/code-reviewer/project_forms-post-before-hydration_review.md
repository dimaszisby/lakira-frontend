---
name: project-forms-post-before-hydration-review
description: Review of fix/253-forms-post-before-hydration (method="post" on every form plus a lint selector and guard test); approve with warnings
metadata:
  type: project
---

Verdict: approve with warnings, branch `fix/253-forms-post-before-hydration` (uncommitted diff, issue #253, ADR-0058).

**How to apply:** For a fix that adds a static attribute everywhere and a lint selector to keep it there, enumerate producers yourself with a grep that is wider than the rule's `files` globs (here `src/components/*` outside `ui` and `layout` is uncovered), then check each mutation of the selector against the guard test's cases (child element carrying the attribute, expression value, spread). Read every handler the attribute is meant to back up, since a path that skips `preventDefault` would turn the fallback into the live path. Confirm a framework claim the ADR rests on by reading the cited node_modules line, and note which of the new tests would also pass on the unfixed build: a "page still answers 200" test is an upgrade canary, not a fix proof, and the ADR should say so. Where the fallback request now has a different method, trace the redirects it can meet (proxy.ts 307s keep POST, and a GET-only route handler then answers 405). Under an embargoed finding on a PUBLIC repo, read the ADR Context, lint comment and registry title for the precondition stated in neutral terms (what the browser does when the attribute is absent); the diff itself reveals the attribute, so the question is whether prose adds the mechanism, and forward-looking wording ("every form carries X, rendered in the server HTML") avoids it. Treat infrastructure claims in Consequences ("neither logs bodies") as needing a citation or softer wording.
