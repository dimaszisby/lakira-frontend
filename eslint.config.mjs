import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Plugins (Flat config style)
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import reactRefresh from "eslint-plugin-react-refresh";
import importX from "eslint-plugin-import-x";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import unusedImports from "eslint-plugin-unused-imports";
import promise from "eslint-plugin-promise";
import security from "eslint-plugin-security";
import sonarjs from "eslint-plugin-sonarjs";
import tailwind from "eslint-plugin-tailwindcss";
import testingLibrary from "eslint-plugin-testing-library";
import jestDom from "eslint-plugin-jest-dom";
import cypress from "eslint-plugin-cypress";
import boundaries from "eslint-plugin-boundaries";
import tseslint from "@typescript-eslint/eslint-plugin";
import parserTs from "@typescript-eslint/parser";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/* Enforce our memo pattern (disallow inline anonymous components in memo).
 * Shared by every block that sets no-restricted-syntax, because a later block
 * replaces the rule's whole option list rather than adding to it. */
const memoComponentSelectors = [
  // default export: React.memo(() => ...)
  {
    selector:
      'ExportDefaultDeclaration > CallExpression[callee.object.name="React"][callee.property.name="memo"] > ArrowFunctionExpression',
    message: "Name the component first, then wrap with memo at export.",
  },
  // default export: memo(() => ...)
  {
    selector:
      'ExportDefaultDeclaration > CallExpression[callee.name="memo"] > ArrowFunctionExpression',
    message: "Name the component first, then wrap with memo at export.",
  },
  // const X = memo(() => ...);
  {
    selector:
      'VariableDeclarator[init.type="CallExpression"][init.callee.name="memo"] > ArrowFunctionExpression',
    message: "Avoid inline anonymous components inside memo(). Define the component (named) first.",
  },
];

/* A colour utility with an opacity modifier, e.g. "bg-surface/60". esquery regexes
 * cannot contain a literal slash, hence \x2F. */
const OPACITY_TINT_PATTERN =
  "/\\b(bg|text|border|ring|divide|outline|fill|stroke|from|via|to|shadow|placeholder)-[a-z0-9-]+\\x2F[0-9]+/";
const TINT_MESSAGE =
  "Opacity tints belong in a token recipe (src/styles/tokens/components), not a class string.";

/* A component never renders an error's own message. For an API error that is the
 * Axios transport text ("Request failed with status code 409"), not the server's
 * sentence; a route boundary shows fixed copy. See .claude/rules/data-access.md.
 *
 * Matched by name: `error`, `err`, `e` or `<anything>Error`, read directly or as a
 * property (`mutation.error`). React Hook Form's `errors.<field>?.message` ends in a
 * field name and stays allowed. src/__tests__/eslint-error-message.test.ts fails if a
 * component directory loses them. */
const ERROR_MESSAGE_TEXT =
  "Render handleApiError(error) for an API error, or fixed copy in an error boundary. error.message is transport text such as 'Request failed with status code 409'. See .claude/rules/data-access.md.";
const errorMessageSelectors = [
  {
    selector:
      "MemberExpression[property.name='message'][object.type='Identifier'][object.name=/^(e|err|error|.+Error)$/]",
    message: ERROR_MESSAGE_TEXT,
  },
  {
    selector:
      "MemberExpression[property.name='message'][object.type='MemberExpression'][object.property.name=/^(error|.+Error)$/]",
    message: ERROR_MESSAGE_TEXT,
  },
];

/* Every form declares method="post" in its markup, whatever the state of the
 * page's scripts; Next renders the page for such a POST without reading it
 * (ADR-0058). A child element's `method` does not count: `:has` sees only the
 * form's own attributes. src/__tests__/eslint-form-method.test.ts fails if a
 * component directory loses it. */
const formMethodSelectors = [
  {
    selector:
      "JSXOpeningElement[name.name='form']:not(:has(JSXAttribute[name.name='method'][value.value='post']))",
    message: 'Give every <form> method="post". See ADR-0058.',
  },
];

/* A query has no retry rule of its own: src/services/api/api.ts sends a failed
 * request again, and a second layer multiplies its tries. Eight queries had one, and
 * a failing list was asked for 16 times (ADR-0077). `retry: false` changes nothing and
 * stays allowed. `ObjectExpression` leaves out the `retry` that an error boundary takes
 * from its props. src/__tests__/eslint-query-retry.test.ts fails if a directory loses it. */
const queryRetrySelectors = [
  {
    selector: "ObjectExpression > Property[key.name='retry'][value.value!=false]",
    message:
      "Only src/services/api/api.ts sends a failed request again. Remove this retry. See ADR-0077.",
  },
];

const config = [
  // What to ignore
  {
    ignores: [
      "**/node_modules/**",
      ".next/**",
      "out/**",
      "dist/**",
      "coverage/**",
      ".turbo/**",
      ".vercel/**",
      "cypress/videos/**",
      "cypress/screenshots/**",
      "documents", // currently documents only used for temp-docs
    ],
  },

  // Base: Next core-web-vitals + Next TS rules
  ...nextCoreWebVitals,

  // Project-wide settings
  {
    files: ["**/*.{ts,tsx,js,jsx}"],
    languageOptions: {
      parser: parserTs,
      parserOptions: {
        sourceType: "module",
        ecmaVersion: "latest",
        project: ["./tsconfig.json", "./cypress/tsconfig.json"],
        tsconfigRootDir: __dirname,
      },
      globals: {
        JSX: "readonly",
      },
    },
    plugins: {
      "react-refresh": reactRefresh,
      "import-x": importX,
      "simple-import-sort": simpleImportSort,
      "unused-imports": unusedImports,
      "@typescript-eslint": tseslint,
      promise,
      security,
      sonarjs,
      tailwindcss: tailwind,
      "testing-library": testingLibrary,
      "jest-dom": jestDom,
      cypress,
      boundaries,
    },
    settings: {
      react: { version: "detect" },
      // let import-x resolve TS paths like "@/src/..."
      "import-x/resolver": {
        typescript: { project: "./tsconfig.json" },
        node: true,
      },

      // Map folders to "element types"

      "boundaries/elements": [
        { type: "app", pattern: "src/app/**" },
        { type: "features", pattern: "src/features/**" },
        { type: "components", pattern: "src/components/**" },
        { type: "constants", pattern: "src/constants/**" },
        { type: "generics", pattern: "src/generics/**" },
        { type: "types", pattern: "src/types/**" },
        { type: "utils", pattern: "src/utils/**" },
        { type: "lib", pattern: "src/lib/**" },
        { type: "services", pattern: "src/services/**" },
      ],
    },

    rules: {
      /* --- General hygiene --- */
      "no-console": ["warn", { allow: ["warn", "error"] }],
      "no-debugger": "warn",

      /* --- Typescript-focused correctness --- */
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "@typescript-eslint/no-unused-vars": "off", // handled by unused-imports
      "unused-imports/no-unused-imports": "warn",
      "unused-imports/no-unused-vars": [
        "warn",
        { vars: "all", varsIgnorePattern: "^_", args: "after-used", argsIgnorePattern: "^_" },
      ],

      /* --- Imports: sorted & stable --- */
      "simple-import-sort/imports": "warn",
      "simple-import-sort/exports": "warn",
      "import-x/consistent-type-specifier-style": ["warn", "prefer-top-level"],

      /* --- React core & hooks --- */
      "react/jsx-uses-react": "off", // React 17+
      "react/react-in-jsx-scope": "off",
      "react/function-component-definition": [
        "error",
        {
          namedComponents: "arrow-function",
          unnamedComponents: "arrow-function",
        },
      ],
      "react/jsx-no-useless-fragment": ["warn", { allowExpressions: true }],
      "react/no-unstable-nested-components": "warn",
      // The app renders no raw HTML and ships no sanitiser (ADR-0028). An
      // exception needs a disable comment with its reason, a sanitiser and a
      // decision record.
      "react/no-danger": "error",
      "react/jsx-no-leaked-render": "warn", // good for accidental hook-in-props issues
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": [
        "warn",
        {
          additionalHooks:
            "(useEvent|useDebouncedCallback|useThrottledCallback|useMemoizedCallback)",
        },
      ],

      /* --- Enforce our memo pattern (disallow inline anonymous in memo) --- */
      // Prefer: define component first, then wrap at export: export default memo(Component)
      "no-restricted-syntax": ["error", ...memoComponentSelectors, ...queryRetrySelectors],

      /* --- React Fast Refresh safety --- */
      // Next.js route files must export these alongside the component.
      "react-refresh/only-export-components": [
        "warn",
        {
          allowConstantExport: true,
          allowExportNames: ["metadata", "generateMetadata", "viewport", "generateViewport"],
        },
      ],

      /* --- A11y --- */
      /* The recommended jsx-a11y set, as errors. `eslint-config-next` already
       * registers the plugin; only `alt-text` was ever switched on, which is why
       * `.claude/rules/accessibility.md` warns not to read a passing lint run as
       * a passing a11y check.
       *
       * Turning the rest on found no defects — all five hits were correct code
       * the rules cannot see the intent of, and carry disable comments giving
       * the reason. The value is forward-looking: these catch the next
       * `<div onClick>` before review does. Listed explicitly rather than spread
       * from the preset so that adding a rule is a visible decision.
       */
      "jsx-a11y/alt-text": "error",
      "jsx-a11y/anchor-has-content": "error",
      "jsx-a11y/anchor-is-valid": "error",
      "jsx-a11y/aria-activedescendant-has-tabindex": "error",
      "jsx-a11y/aria-props": "error",
      "jsx-a11y/aria-proptypes": "error",
      "jsx-a11y/aria-role": "error",
      "jsx-a11y/aria-unsupported-elements": "error",
      "jsx-a11y/autocomplete-valid": "error",
      "jsx-a11y/click-events-have-key-events": "error",
      "jsx-a11y/heading-has-content": "error",
      "jsx-a11y/html-has-lang": "error",
      "jsx-a11y/iframe-has-title": "error",
      "jsx-a11y/img-redundant-alt": "error",
      "jsx-a11y/interactive-supports-focus": "error",
      "jsx-a11y/label-has-associated-control": "error",
      "jsx-a11y/mouse-events-have-key-events": "error",
      "jsx-a11y/no-access-key": "error",
      "jsx-a11y/no-autofocus": "error",
      "jsx-a11y/no-distracting-elements": "error",
      "jsx-a11y/no-noninteractive-element-interactions": "error",
      "jsx-a11y/no-noninteractive-element-to-interactive-role": "error",
      "jsx-a11y/no-noninteractive-tabindex": "error",
      /* Off, deliberately. Its common case is `role="list"` on a `<ul>`, which
       * is NOT redundant here: Tailwind's preflight sets `list-style: none` on
       * every ul, and Safari + VoiceOver drop list semantics from a list styled
       * that way — item count and boundaries stop being announced. The three
       * mobile lists restate the role for exactly that reason, so enabling this
       * rule would push someone to remove them and regress screen-reader output.
       */
      "jsx-a11y/no-redundant-roles": "off",
      "jsx-a11y/no-static-element-interactions": "error",
      "jsx-a11y/role-has-required-aria-props": "error",
      "jsx-a11y/role-supports-aria-props": "error",
      "jsx-a11y/scope": "error",
      "jsx-a11y/tabindex-no-positive": "error",

      /* --- Tailwind ergonomics --- */
      "tailwindcss/classnames-order": "warn",
      "tailwindcss/no-contradicting-classname": "error",
      // If you heavily use custom classnames/tokens, keep this off to avoid noise:
      "tailwindcss/no-custom-classname": "off",

      /* --- Promises & async best practices --- */
      "promise/catch-or-return": "warn",
      "promise/no-nesting": "warn",

      /* --- Bug/footgun scanners --- */
      "sonarjs/no-duplicate-string": "warn",
      "sonarjs/prefer-immediate-return": "warn",
      // Security plugin can be noisy for FE; keep the best ones on
      "security/detect-object-injection": "off",

      /* --- No string becomes code (audit 2026-11-28, S-21; #266) ---
       * The production CSP refuses eval when a page runs (ADR-0026); these
       * refuse it when the code is written. The typed no-implied-eval replaces
       * the core rule, which misses a string held in a variable.
       * src/__tests__/eslint-eval.test.ts fails if a later block drops one.
       */
      "no-eval": "error",
      "no-new-func": "error",
      "no-implied-eval": "off",
      "@typescript-eslint/no-implied-eval": "error",

      // ▼ added: enforce dependency direction
      "boundaries/element-types": [
        "error",
        {
          default: "disallow",
          rules: [
            // app (Next.js routes) can depend on everything below it
            {
              from: "app",
              allow: [
                "features",
                "components",
                "services",
                "lib",
                "utils",
                "generics",
                "constants",
              ],
            },

            // features can use shared UI primitives, cross-cutting libs & pure utils/types
            {
              from: "features",
              allow: ["components", "services", "lib", "utils", "types", "generics", "constants"],
            },

            // components can use cross-cutting libs & pure utils/types
            { from: "components", allow: ["lib", "utils", "types", "generics", "constants"] },

            // services can use cross-cutting libs & pure utils/types
            { from: "services", allow: ["lib", "utils", "types", "generics", "constants"] },

            // lib can only depend on utils & generics (no feature imports)
            { from: "lib", allow: ["utils", "types", "generics", "constants"] },

            // utils can only depend on generics
            { from: "utils", allow: ["generics", "constants"] },

            // types can only depend on generics
            { from: "types", allow: ["generics", "constants"] },

            // generics (type-only) depends on nothing inside the repo
            { from: "generics", allow: [] },

            // constants are leaf values: importable everywhere, importing nothing
            { from: "constants", allow: ["constants"] },
          ],
        },
      ],
    },
  },

  /* Shared UI primitives: styling lives in token and recipe CSS, never in the component.
   * See .claude/rules/styling.md. Colours outside the token set are already impossible
   * (tailwind.config.mjs replaces the default palette); these rules close the rest. */
  {
    files: ["src/components/ui/**/*.tsx"],
    ignores: ["src/components/ui/**/__tests__/**"],
    settings: {
      tailwindcss: { callees: ["cn", "clsx", "classnames"] },
    },
    rules: {
      /* Primitives have no business reaching for an escape hatch: everything
       * they need is a token. This stays scoped to `ui/` deliberately — a page
       * may legitimately need `min-h-[50vh]` or `[scrollbar-width:none]`, which
       * are viewport units and raw CSS properties the token system does not
       * model, not colour or spacing bypasses. */
      "tailwindcss/no-arbitrary-value": "error",
    },
  },

  /* Token discipline, everywhere a component is written.
   *
   * These two rules protect the token system's actual jurisdiction — colour —
   * so they apply far wider than the primitives. An ad-hoc tint produces a
   * colour that exists in no token, so nothing can check its contrast and dark
   * mode cannot override it independently; a non-custom-property inline style
   * puts styling in the markup where no recipe can reach it.
   *
   * Widened from `ui/` on 2026-09-15. See .claude/rules/styling.md.
   *
   * The same block keeps a component from rendering `error.message`, since it is
   * the one that sets no-restricted-syntax for component files (2026-10-16). */
  {
    files: [
      "src/components/ui/**/*.tsx",
      "src/components/layout/**/*.tsx",
      "src/features/**/*.tsx",
      "src/app/**/*.tsx",
    ],
    ignores: ["src/**/__tests__/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...memoComponentSelectors,
        ...queryRetrySelectors,
        ...errorMessageSelectors,
        ...formMethodSelectors,
        { selector: `Literal[value=${OPACITY_TINT_PATTERN}]`, message: TINT_MESSAGE },
        { selector: `TemplateElement[value.raw=${OPACITY_TINT_PATTERN}]`, message: TINT_MESSAGE },
        {
          selector:
            "JSXAttribute[name.name='style'] > JSXExpressionContainer > ObjectExpression > Property[key.type='Identifier']",
          message:
            'Inline styles may only set CSS custom properties (e.g. { "--swatch": hex }) that a recipe reads.',
        },
      ],
    },
  },

  /* Runtime code may not import a devDependency.
   *
   * CI's pull-request audit covers production dependencies only (ADR-0023). A
   * runtime import of a devDependency would ship that package while hiding it
   * from the audit, so this rule is what keeps the audit's scope true. Type-only
   * imports are allowed: they are erased at build time. */
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/__tests__/**", "src/test-utils/**", "src/**/*.d.ts"],
    rules: {
      "import-x/no-extraneous-dependencies": ["error", { devDependencies: false }],
    },
  },

  /* The monitoring vendor stays behind the adapter.
   *
   * Sentry runs on the server only (ADR-0024): `src/instrumentation.ts` loads it
   * by dynamic import when a DSN is set, and everything else reports through the
   * logger. An import anywhere else would put the SDK in a client bundle, or tie
   * feature code to one provider.
   *
   * The same block bans `next/font/google` (ADR-0051, #201): that loader downloads
   * the font during `next build`. It shares this block, and so its `ignores`,
   * because flat config replaces a rule's options rather than merging them: a
   * second `no-restricted-imports` block would silently drop the Sentry ban for
   * every file both cover. Neither ignored file loads a font. */
  {
    files: ["**/*.{ts,tsx,mjs}"],
    ignores: ["src/instrumentation.ts", "src/lib/monitoring/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@sentry/*"],
              message:
                "Report through `logger` from src/lib/logger.ts. Only src/instrumentation.ts and src/lib/monitoring/** may import the vendor SDK (ADR-0024).",
            },
            {
              group: ["next/font/google"],
              message:
                "next/font/google downloads the font during `next build`, so every build depends on Google being reachable (#201). Commit the file and load it with next/font/local in src/app/fonts.ts (ADR-0051).",
            },
          ],
        },
      ],
    },
  },

  /* No file is exempt from the boundary rule. Six files in `components` once
   * were, quarantined here while they reached up into `features`/`services`;
   * the last two, Header and Sidebar, were brought inside it on 2026-10-13
   * (kit `unquarantine-layout-files`). Do not start a new list.
   */

  /*
   * React Context files export a Provider and its consumer hook together — the
   * standard Context shape. only-export-components would have every context
   * split in two, and its only payoff is dev-time Fast Refresh: editing such a
   * file re-runs it and its importers instead of patching it in place, which
   * can reset state under that provider. Not worth a second file per context.
   * See .claude/rules/code-style.md.
   */
  {
    files: ["**/*Context.tsx", "**/context.tsx"],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },

  /* Test files (React Testing Library | Jest DOM) */
  {
    files: ["**/*.{test,spec}.{ts,tsx}"],
    rules: {
      "boundaries/element-types": "off",
      "testing-library/no-await-sync-events": "warn",
      "testing-library/no-debugging-utils": "warn",
      "testing-library/no-node-access": "off",
      "jest-dom/prefer-enabled-disabled": "warn",
      "jest-dom/prefer-checked": "warn",
      "jest-dom/prefer-to-have-text-content": "warn",
    },
  },

  /* Cypress e2e */
  {
    files: ["cypress/**/*.{ts,tsx,js}"],
    plugins: { cypress },
    languageOptions: { globals: { cy: "readonly", Cypress: "readonly" } },
    rules: {
      "boundaries/element-types": "off",
      "cypress/no-assigning-return-values": "error",
      "cypress/no-unnecessary-waiting": "warn",
      "cypress/assertion-before-screenshot": "warn",
      // A Cypress chainable has `.then` but is not a Promise: it has no `.catch`, is not awaited,
      // and nesting `.then` is how Cypress sequences commands. Both rules misread it.
      "promise/catch-or-return": "off",
      "promise/no-nesting": "off",
    },
  },

  /* Types generated from the OpenAPI snapshot.
   *
   * `npm run api:types:generate` writes this file and nothing edits it by hand, so a
   * repeated literal there cannot become a constant. Header names repeat once per
   * operation that declares them (backend #168). Every other rule still runs. */
  {
    files: ["src/types/api/generated/**"],
    rules: {
      "sonarjs/no-duplicate-string": "off",
    },
  },
];

export default config;
