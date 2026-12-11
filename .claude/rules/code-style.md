# Code Style

## Formatting

Prettier owns formatting — do not hand-format. `.prettierrc.json`: double quotes, semicolons, `trailingComma: "all"`, `printWidth: 100`, `tabWidth: 2`, LF.

`.claude/hooks/format-on-edit.sh` runs Prettier (and Stylelint for CSS) after every edit, so formatting drift should never reach a commit.

## Components

- **Arrow functions only.** `react/function-component-definition` is an error for both named and unnamed components.
- **Never inline an anonymous component in `memo()`.** Name it first, wrap at export:

  ```tsx
  const MetricCard = ({ metric }: Props) => { … };
  export default memo(MetricCard);
  ```

  Three `no-restricted-syntax` selectors enforce this — `export default memo(() => …)`, `export default React.memo(() => …)`, and `const X = memo(() => …)` all error.

- `react-refresh/only-export-components` warns when a component file exports non-components. Constants are exempt; move anything else out.

  **Context files are exempt** — `**/*Context.tsx` and `**/context.tsx`. They export a Provider and its consumer hook together, the standard Context shape, and keep doing so; do not split them. The rule's only payoff is dev-time Fast Refresh: per `node_modules/next/dist/docs/03-architecture/fast-refresh.md`, editing a file with non-component exports re-runs it and its importers rather than patching it in place, which can reset state under that provider. Name a new context file to match the globs rather than adding a per-file exception. Decided 2026-09-24.

## Imports

- `simple-import-sort` owns order. Run `lint:fix` rather than reordering by hand.
- Type imports are inline: `import { type Foo } from "..."` (`consistent-type-imports` with `fixStyle: "inline-type-imports"`).
- Use path aliases, not deep relative paths. See `.claude/rules/architecture.md` for the list and the two hazards.

## TypeScript

Type-aware rules are on and are errors, not warnings:

- `@typescript-eslint/no-floating-promises` — every promise is awaited, returned, or explicitly voided.
- `@typescript-eslint/no-misused-promises` — no async function passed where a sync one is expected. This bites most often on `onClick={async () => …}`; wrap it in a sync handler that calls the async work.

Unused variables are handled by `unused-imports`, not `@typescript-eslint`. Prefix intentionally-unused with `_`.

## Naming

| Kind | Convention |
|---|---|
| Variables, functions | `camelCase` |
| Components, types, interfaces | `PascalCase` |
| Constants | `UPPER_SNAKE` |
| Files | `kebab-case`, except component files which are `PascalCase.tsx` |
| Booleans | `is*` / `has*` / `should*` |
| Feature hooks | `<operation>.<kind>.ts` — see `.claude/rules/architecture.md` |
| Zod atoms | `z`-prefixed in `src/constants/zod-rules.ts` |

## Class names

Merge with `cn()` from `src/lib/cn.ts` (clsx + tailwind-merge). Never concatenate class strings manually — `tailwind-merge` is what resolves conflicting utilities.

`tailwindcss/classnames-order` warns; `tailwindcss/no-contradicting-classname` errors. `no-custom-classname` is deliberately off because the token system defines semantic classes (`.text-body1`, `.button`) that the plugin cannot know about.

For what classes to reach for, see `.claude/rules/styling.md`.

## Logging

`no-console` allows `console.warn` and `console.error` only. `console.log` warns. Dev-only diagnostics go behind `process.env.NODE_ENV !== "production"`, matching the pattern in `src/services/api/withApiErrorHandling.ts`.

## Other active rules worth knowing

- `no-restricted-syntax` rejects reading `.message` off an error in a component file (`src/components/{ui,layout}`, `src/features`, `src/app`, `.tsx`, tests excluded): render `handleApiError(error)`, or fixed copy in a boundary. It matches by name — `error`, `err`, `e`, `<anything>Error`, read directly or as a property such as `mutation.error` — so React Hook Form's `errors.<field>?.message` stays allowed. It cannot see a destructured `{ message }`, `String(error)`, or an error held under another name. `src/__tests__/eslint-error-message.test.ts` fails if a later config block drops the selectors. Added 2026-10-16 (register row F-28).
- `no-restricted-syntax` rejects a `<form>` without `method="post"`, in the same component directories ([ADR-0058](../../docs/explanation/decisions/adr-0058-every-form-posts.md)). Only the form's own attribute counts, spelled in lower case; a spread or an expression is flagged. `src/__tests__/eslint-form-method.test.ts` fails if a later config block drops the selector. Added 2026-12-08 (#253).
- `no-eval`, `no-new-func` and `@typescript-eslint/no-implied-eval` are errors in every `.ts`, `.tsx`, `.js` and `.jsx` file: no string becomes code (S-21, #266). The production CSP refuses eval at runtime too (ADR-0026). The typed `no-implied-eval` replaces the core rule, which stays off: the core one misses a string held in a variable, and both on would report each hit twice. Do not switch the core rule back on. `.mjs` files match no project-wide block, so these do not reach `scripts/*.mjs`. `src/__tests__/eslint-eval.test.ts` fails if a later block drops one.
- `react/jsx-no-leaked-render` — `{count && <X/>}` renders a literal `0`. Use a ternary or `Boolean()`.
- `react/no-unstable-nested-components` — do not define a component inside another component's body.
- `promise/catch-or-return`, `promise/no-nesting`.
- `sonarjs/no-duplicate-string`, `sonarjs/prefer-immediate-return`.
- `security/detect-object-injection` is off — too noisy for frontend code.
- `import-x/no-extraneous-dependencies` — runtime code in `src/` (not tests, not `test-utils`) may not import a devDependency. CI's PR audit skips devDependencies (ADR-0023), so such an import would ship a package nothing audits. Move it to `dependencies`. Type-only imports are fine.

**Warnings fail lint.** `npm run lint` is `eslint . --max-warnings=0` as of 2026-09-24, so a warning fails CI's `checks` job exactly as an error does. The distinction between `warn` and `error` in `eslint.config.mjs` is now only how the editor displays it. Fix the warning; if a rule is wrong for a whole class of file, scope an override with its reason next to it, as the context-file exemption above does. Never raise `--max-warnings` to make a build pass.

## Editing hazards

**Never write an escape sequence for a control character through an editing tool.** `"\u0000"`
was stored as a literal NUL byte: the suite stayed green, git marked the file binary, and the commit
message that described it was refused. Use a plain-ASCII value or build the string in code. When one
seems unavoidable, scan the staged files, the untracked files and the commit draft, since
`git diff --name-only` misses the last two (2026-09-23).
