---
name: security-audit-probe-phase-review
description: Reviewing a public audit folder that withholds unfixed findings; where leaks hide beyond the withheld sections themselves
metadata:
  type: project
---

Request changes; phase 4 (probes) of the 2026-11-28 security audit, branch docs/217-security-audit-2026-11-28.

**How to apply:** When a public record withholds a finding, read the withheld section last and the
rest first. Leaks sit in the neighbours: verbs that turn a static observation into a result
("confirmed by"), the withheld probe's own Procedure line (what it varied), rows kept from an
earlier phase that state the mechanism and now sit beside "probed, withheld", environment or tooling
lists in a setup table, and boundary or category columns that narrow where a finding lives. Prefer
"probed by P-NN, result withheld" over any word that states the outcome. Then cross-check
universal claims ("every response", "all N checks") against the other probes in the same log, and
check that a scan claimed in an earlier phase's row was actually run (read the command flags).
Recount totals by script, and check every unchanged line the phase made false (counts of sources,
"unverified" questions, "a week later").
