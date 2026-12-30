---
paths:
  - src/app/**
  - src/features/**
  - src/components/**
  - src/services/**
  - src/lib/**
  - src/utils/**
  - src/generics/**
  - src/types/**
  - eslint.config.mjs
---

# Architecture

## Layer boundaries

Enforced by `eslint-plugin-boundaries` in `eslint.config.mjs`. Violating this fails `npm run lint`.

```
app        → features, components, services, lib, utils, generics, constants
features   → components, services, lib, utils, types, generics, constants
components → lib, utils, types, generics, constants
services   → lib, utils, types, generics, constants
lib        → utils, types, generics, constants
utils      → generics, constants
types      → generics, constants
generics   → (nothing)
constants  → constants
```

`constants` is a leaf: every layer may import it, and it imports nothing but other constants.

`generics` is the dependency-free base; `app` (routes) sits at the top. `components` is the shared design-system layer — **`app` and `features` consume it, and it must never reach back up into either.** A UI primitive that needs to know about a feature is not a primitive; it belongs in that feature.

Feature-specific UI lives in `src/features/<name>/components/`; route-specific UI lives in `src/app/**/_components/`; only genuinely shared, feature-agnostic UI belongs in `src/components/`.

Three things to know about the enforcement:

- The rule set is disabled for `**/*.{test,spec}.{ts,tsx}` and `cypress/**`.
- `app → types` is **not** in the allow list. Route files that need a DTO type should reach it through the feature module.
- **No file is exempt.** Six `components` files were once quarantined at the bottom of `eslint.config.mjs` with the rule turned off. `CategorySelect` and `Visualization` moved into their feature modules on 2026-09-11; `withAuth.tsx` and `HydrateUser.tsx` were deleted on 2026-09-22; `Header.tsx` and `Sidebar.tsx` were inverted on 2026-10-13 (kit `unquarantine-layout-files`). Do not start a new list. When a shared component needs application state, the `app` or `features` caller passes it in as props: `src/app/(app)/_components/AppShell.tsx` owns the sign-out mutation and hands `Layout` and `Sidebar` an `onLogout` handler.

If you add a directory that should be its own layer, add it to **both** `settings["boundaries/elements"]` and the `boundaries/element-types` rules. A `from: <type>` rule with no matching `elements` entry silently matches nothing — that exact mistake left the `components` layer unenforced until 2026-08-17, and 18 inversions accumulated behind it (lesson of 2026-08-17: `git show 9c081c3:.claude/lessons.md`).

## Feature modules

A feature under `src/features/<name>/` uses this anatomy. Not every file is required, but when a concern exists it goes in the named file — do not invent a new location for it.

| File | Holds |
|---|---|
| `api.ts` | Raw calls. Every function wrapped in `withApiErrorHandling(fn, "name")` and unwrapped with `unwrap(res)`. Takes `opts: RequestOpts` (`{signal, headers}`); POSTs may take an `idempotencyKey`. |
| `keys.ts` | Query-key factory. Normalize inputs (see `normalizeCursor` in `metric-categories/keys.ts`) so equivalent params produce identical keys. |
| `cache.ts` | Invalidation helpers, e.g. `invalidateMetricCategoryLists(qc)`. Mutations call these; they do not inline `queryClient.invalidateQueries`. |
| `mappers.ts` | `toVM(dto) → VM`. DTO shape stops here. |
| `presenters/` | VM → strictly-non-nullable UI shape. |
| `view-models.ts` | `XVM`, `XUI`, `XCursorPageVM`. |
| `types.ts` | Form types derived from the Zod schema. |
| `sort.ts` | Sort params, defaults, filter and cursor-page types. |
| `listSearchParams.ts` | The URL search-param contract for list state. |
| `hooks/` | One file per operation, named `<operation>.<kind>.ts` — `detail.query.ts`, `create.mutation.ts`, `list.cursor-page.query.ts`, `list.cursor-infinite.query.ts`, `list.offset.query.ts`. Re-exported from `hooks/index.ts`. |
| `components/` | Feature UI plus `components/__tests__/`. |

**Known deviations** — match the convention above for new work, do not copy these: `metrics` keeps a local `metric.api.ts` / `metric.dto.ts` instead of using `api.ts` and `src/types/dtos/`; `data-visualizations` is flat (`hooks.ts`, `state.ts`, `viz-helpers.ts`); `auth` splits its calls: `api.ts` holds email verification and password operations, while register, login, logout and the profile read stay in `src/services/api/auth.api.ts`.

Cross-feature imports are allowed only through `src/features/shared/` (`buildQueryString`, `buildCursorQueryString`, `CursorListParams`).

## Routing — App Router

App Router only. There is no `src/pages`. Route groups: `(app)` for the authed shell, `(auth)` for login/register.

### Error boundaries

Each route group has an `error.tsx`, so a render error keeps the group's layout around it. `dashboard` and `metrics/[metricId]` have their own with a more specific title. `src/app/global-error.tsx` is the last resort: it replaces the whole document, and it is what an error thrown by a group's own `layout.tsx` still reaches.

- **Every `error.tsx` renders `RouteErrorPanel`** (`src/components/ui/RouteErrorPanel.tsx`) and passes a title. Do not write a second fallback. It renders `ErrorPanel` and also reports the error; a request that failed inside a page renders `ErrorPanel` itself, or `LoadError` inside a card.
- **Never render `error.message` in a boundary.** The panel shows fixed copy and the `digest`. Same rule as `.claude/rules/data-access.md` for API errors, and the same lint rule enforces it.
- **Pass Next's `retry`, not `reset`.** `retry` fetches the segment again; `reset` only clears the error (Next 16.3; kit `route-error-boundaries`, D-01).
- A new `error.tsx` must be added to the list in `src/app/__tests__/route-error-boundaries.test.tsx`, which fails otherwise.
- **Every `@modal` slot has its own `error.tsx`**, re-exporting `src/app/(app)/_components/ModalRouteError.tsx`: the error shows in a dialog over the page, which stays. Without it the error reaches the group boundary and replaces the page under the dialog too (register row F-47). `src/app/__tests__/parallel-route-interceptors.test.ts` fails for a slot without one.

### Parallel `@modal` slots + intercepting routes

List/detail pages that support "edit in a modal over the list" use parallel routes with intercepting segments:

```
metric-categories/
  @modal/default.tsx
  @modal/(.)new/page.tsx              ← intercepts /metric-categories/new
  [categoryId]/@modal/(.)edit/page.tsx
  new/page.tsx                        ← the real route, e.g. on hard refresh
  [categoryId]/edit/page.tsx
```

**Every layout in a tree that has an `@modal` slot must render `{modal}` alongside `{children}`**, or Next throws `Invalid interception route`. When adding a nested route level under a modal-enabled section, check whether it needs its own `@modal` + `default.tsx` pair. A slot goes beside the layout of the page its dialog opens over; in a folder with no layout it never opens there, and no error says so (#344). `src/app/__tests__/parallel-route-interceptors.test.ts` fails for such a slot. See `docs/internal/incidents/fix-metric-modal-routing-20251130.md`.

Use `/new-route` to scaffold these — it holds the invariant so you do not have to.

### Next 16 gotchas, all from logged incidents

- `params` and `searchParams` are **Promises**. Always `await` them; never destructure synchronously.
- Server-side fetches for protected routes go through `/api/proxy/[...path]` and must forward the session cookie (`__Host-lakira_token`) via `getServerAuthHeaders()`. An SSR prefetch without it silently 401s.
- **A dialog with an address of its own leaves through `useDialogRoute`** (`src/hooks/useDialogRoute.ts`), never with a `router.back()` of its own. Going back restores the cached RSC tree, so `close` pairs it with `router.refresh()`; the one dialog without that showed stale data (#388). After a deletion, `leaveDeleted` puts the list in the place of the deleted record's own page ([ADR-0079](../../docs/explanation/decisions/adr-0079-a-deletion-leaves-the-page-of-what-is-gone.md)). A dialog that was opened by its address has no page of the app behind it, so both put its own page in its place instead. That page has to be fetched: render a placeholder while `isLeaving` is true, or the form can be sent twice ([ADR-0082](../../docs/explanation/decisions/adr-0082-a-dialog-opened-by-its-address-closes-to-its-page.md)). The user can leave before the form's answer comes, and both then only update the page they are on, so call them after a save without asking whether the dialog is still there (#413, [ADR-0086](../../docs/explanation/decisions/adr-0086-a-dialog-is-left-once.md)). A refusal that comes by then has no dialog to show it: the form calls `onRefused` with `refusalMessage(...)` in every `catch`, and the dialog passes the hook's `tellRefusal` (#420, [ADR-0087](../../docs/explanation/decisions/adr-0087-a-refusal-is-told-wherever-the-user-is.md)).
- **A form on a page sends with `mutateAsync` and calls `useTellRefusal` (`src/hooks/useTellRefusal.ts`) in
  its `catch`**, beside showing the refusal itself. What is passed to `mutate` does not run once the page is
  gone (#423, [ADR-0088](../../docs/explanation/decisions/adr-0088-a-page-tells-a-refusal-too.md)).
- **A page that a dialog can open over reads its own address through `usePageSearchParams`**
  (`src/hooks/usePageSearchParams.ts`), and writes it through `useRouteSync`. The page stays on screen
  behind the dialog, and `useSearchParams` and `usePathname` then give it the dialog's address: four
  lists lost their sort and page, and put their own address back in the bar (#409,
  [ADR-0084](../../docs/explanation/decisions/adr-0084-a-page-behind-a-dialog-keeps-its-own-address.md)).
  Tabs in a layout go by `useSelectedLayoutSegment`, which gives the page behind the dialog (#415).
- **A list with a search field takes its text from `useListSearch`** (`src/hooks/useListSearch.ts`).
  Next drops a navigation that is loading when another one starts, so a timer or an effect that writes
  the address can cancel what the user has just pressed: a search did that to a dialog (#414). Look at
  `isNavigationOnItsWay()` and at the bar first. The bar is ahead of `usePathname` while Back loads
  ([ADR-0085](../../docs/explanation/decisions/adr-0085-a-list-search-follows-the-address.md)).
- **A page leaves out what the user's role does not allow, and does not ask for its data.** The role is that of the
  `isCurrent` row of `GET /organizations`, and `src/features/organizations/roles.ts` says what it may do. While it is
  not known, nothing is offered. The backend decides in any case
  ([ADR-0090](../../docs/explanation/decisions/adr-0090-a-page-offers-what-the-users-role-allows.md)).
- Client-only hooks (`useRouter`, `useState`, …) cannot live in a file that is still a server component. Split out a client child.
- **A file loaded by convention runs only if its name and directory match the version's
  convention**: the proxy, instrumentation, route handlers, config. `middleware.ts` at the repo root
  never ran once Next 16 renamed it to `proxy` under `src/`, and the layout's own redirect hid it.
  Check `node_modules/next/dist/docs/`, and prove a gate runs before trusting it; the matcher test
  now reads `src/proxy.ts` by path (2026-09-12).

## Path aliases

`@/features/*`, `@/services/*`, `@/api/*` (→ `src/services/api/*`), `@/lib/*`, `@/utils/*`, `@/generics/*`, `@/types/*`, `@/hooks/*`, `@/constants/*`, `@/components/*`, `@/ui/*` (→ `src/components/ui/*`), `@/app/*`, `@/styles/*`, `@/src/*`.

Declared in **both** `tsconfig.json` and `jest.config.ts` `moduleNameMapper` — adding one means editing both.

Two hazards: the same module is currently reachable three ways (`@/services/api/api`, `@/src/services/api/api`, `@/api/api`) — prefer the most specific alias and stay consistent within a file. And `@/validators/*` is declared but `src/validators/` does not exist; do not use it.
