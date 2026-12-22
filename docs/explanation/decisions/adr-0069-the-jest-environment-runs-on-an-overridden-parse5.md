# ADR-0069 - The Jest environment runs on an overridden parse5

- **Status:** Proposed
- **Date:** 2026-12-23
- **Related:** ADR-0023 (pull requests block on production advisories only), ADR-0067 (dependency
  advisories are fixed within a set time)
- **Origin:** issue #312; nightly `dependency-audit` run 51026166164, 2026-12-22

---

## Context

GHSA-wp8c-jm64-5g84 is a high advisory, a denial of service in `parse5` 7.0.0 to 8.1.0. It is fixed
in 8.1.1, and no 7.x release carries the fix. The repository has `parse5` through one development
path only: `jest-environment-jsdom` 29.7.0 brings `jsdom` 20.0.3 and `@types/jsdom` 20.0.1, and both
ask for `parse5` 7.

Nothing that ships is affected and pull requests are not blocked (ADR-0023), but the nightly audit
is red, and a run that is always red hides the next advisory. ADR-0067 gives a high advisory in
development tooling 30 days: 2027-01-21.

## Decision

`package.json` carries an `overrides` entry that gives everything under `jest-environment-jsdom`
`parse5` `^8.1.1`. Jest stays on 29. The entry names `jest-environment-jsdom` rather than applying
to the whole tree, so a package added later that needs `parse5` 7 is not moved to 8 unnoticed.

Remove the entry when the Jest environment uses a `jsdom` that asks for a fixed `parse5` itself.

## Options considered

- **Jest 30.** Rejected: it does not clear the advisory. `jest-environment-jsdom` 30.5.2 asks for
  `jsdom` 26, which resolves the same `parse5` 7.3.0.
- **Jest 30 with `@jest/environment-jsdom-abstract` and `jsdom` 31.** Clears it, but needs an
  environment file of our own and a major upgrade of the test runner, and on 2026-12-23 it brought
  18 moderate findings (`glob`, `minimatch`) into a tree that has none.
- **Wait for a compatible fix, as a `state:upstream` issue.** ADR-0067 allows it when the only fix
  is an override. Rejected: the nightly run would stay red meanwhile, and this override works.

On 2026-10-11 an override forcing `postcss-selector-parser` 7 under `tailwindcss` 3 was refused
([record](../../internal/todos/2026-10-11-todo-dev-advisories-without-patch.md)). That advisory was
moderate and the package sits in the tool that generates the shipped CSS. This one is high, and the
package only parses HTML inside tests.

## Consequences

- `jsdom` 20 runs on a major version of `parse5` it does not declare. The unit and integration
  suites are what shows that it works; an HTML parsing oddity in a test should bring this record to
  mind.
- `parse5` 8 is published as ES modules only, and `jsdom` 20 loads it with `require`. That works on
  the Node 24 this repository requires, and fails on a Node version that cannot `require` an ES
  module.
- `package.json` cannot hold a comment, so the entry does not explain itself. This record does.

## References

- [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84)
