# Security audit 2027-01-02 — Control matrix

- **Audited commit:** `f4553ee535071c57375c26d297de74d47dc3271a`. Every `file:line` is at that commit.
- **Basis:** OWASP ASVS 5.0.0 (`OWASP/ASVS` at `v5.0.0_release`, `5cf9b03`), every Level 1 and Level 2
  requirement, 253 in all ([D-01](../decisions.md)). The rows and their order are those of the
  [2026-11-28 matrix](../audit-2026-11-28/control-matrix.md), so the two runs compare row by row.
- **Grades:** Met, Partial, Not met, N/A, as the [plan](security-audit-plan.md#grades) sets them. Every
  row was read again at the audited commit; no grade was copied.
- **Columns:**
  - **Requirement** is a short paraphrase; the pinned chapter file has the exact text.
  - **Evidence** is `path:line`, or "no file found". An N/A row gives its reason first.
  - **Enforced by** names the test, lint rule or CI job that fails if the control regresses, or says
    "nothing enforces it".
  - **Finding** is the `S-NN` of the [findings log](findings-log.md) that carries a Partial or Not met
    row. The 2026-11-28 matrix named a threat here.
- **Disclosure:** a row that reads "Details withheld" touches a weakness that is not fixed.

## V1 Encoding and Sanitization

### V1.1 Encoding and Sanitization Architecture

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.1.1 | 2 | Decode input to canonical form once, before processing | Met | Next decodes a route segment once; the proxy then treats it as one opaque component and encodes it again (`src/lib/auth-paths.ts:169-190`). Query values are read decoded and encoded again by `URLSearchParams` (`src/app/api/proxy/[...path]/route.ts:163-165`). A return path is parsed once and its parsed form is used (`src/lib/routes.ts:65-75`) | — | `src/lib/__tests__/auth-paths.test.ts`, `src/lib/__tests__/routes.test.ts` | — |
| 1.1.2 | 2 | Encode output as the last step, or let the interpreter do it | Met | React escapes text at render. The one hand-built HTML page escapes both values where it uses them (`src/app/api/auth/revive/route.ts:40-41`, `:56-57`) | ADR-0028 | lint: `react/no-danger`; nothing enforces the revive page's escaping (its test uses values that are already percent-encoded) | — |

### V1.2 Injection Prevention

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.2.1 | 1 | Context-appropriate output encoding for HTML, attributes, CSS, headers | Met | JSX escapes text and attributes; raw HTML fails lint (`eslint.config.mjs:213`). The revive page escapes `&<>"` (`src/app/api/auth/revive/route.ts:40-41`) and its `Location` is the URL parser's output (`:31-37`). A category colour reaches CSS only as a custom property, and the chip, the one place rendered on the server, accepts a hex colour only (`src/features/metric-categories/components/CategoryChip.tsx:12`, `:21-22`) | ADR-0028, ADR-0040 | lint: `react/no-danger` | — |
| 1.2.2 | 1 | URLs built from untrusted data are encoded; only safe protocols | Met | Query keys and values are encoded (`src/lib/routes.ts:47-49`); so are proxy path segments (`src/lib/auth-paths.ts:180`) and the session id (`src/features/auth/api.ts:164`). Other ids go into client paths as they are (`src/features/organizations/api.ts:131`): they are backend ids, or route parameters Next hands over still encoded, and the proxy refuses a segment that holds a separator (`src/lib/auth-paths.ts:170-173`). Every `href` comes from a route helper, and a return path must resolve to this origin (`src/lib/routes.ts:65-75`) | — | `src/lib/__tests__/routes.test.ts`, `src/lib/__tests__/auth-paths.test.ts` | — |
| 1.2.3 | 1 | Encoding when building JavaScript or JSON | Met | JSON is built by `JSON.stringify` or `NextResponse.json` (`src/lib/auth-refresh.ts:415`, `src/lib/proxy-error-body.ts:79`, `src/lib/json-response.ts:16-20`). The app writes no script of its own; `next-themes`' inline script gets the nonce (`src/app/providers.tsx:36`) | ADR-0026 | e2e (csp): `cypress/e2e/csp/public-pages.cy.ts`, for the script; nothing for the JSON | — |
| 1.2.4 | 1 | Parameterised database queries | N/A | No database in this app; owned by lakira-backend. No file found | — | nothing enforces it (N/A) | — |
| 1.2.5 | 1 | No OS command injection | N/A | `src/` runs no OS command outside its tests; no file found | — | nothing enforces it (N/A) | — |
| 1.2.6 | 2 | No LDAP injection | N/A | No LDAP; no file found | — | nothing enforces it (N/A) | — |
| 1.2.7 | 2 | No XPath injection | N/A | No XPath; no file found | — | nothing enforces it (N/A) | — |
| 1.2.8 | 2 | LaTeX processors configured securely | N/A | No LaTeX; no file found | — | nothing enforces it (N/A) | — |
| 1.2.9 | 2 | Regular-expression metacharacters escaped | N/A | No `RegExp` is built from input. The one constructor call outside tests takes a constant string (`src/constants/zod-rules.ts:70-72`) | — | nothing enforces it (N/A) | — |

### V1.3 Sanitization

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.3.1 | 1 | WYSIWYG HTML input sanitised by a known library | N/A | No rich-text input; raw HTML rendering is banned (`eslint.config.mjs:213`) | ADR-0028 | nothing enforces it (N/A) | — |
| 1.3.2 | 1 | No `eval()` or other dynamic code execution | Met | No `eval` or `new Function` in `src/`. `no-eval`, `no-new-func` and the typed `no-implied-eval` are errors (`eslint.config.mjs:309-312`). `'unsafe-eval'` is added in development only (`src/lib/csp.ts:59`); zod runs jitless (`src/instrumentation-client.ts:18`) | ADR-0026, ADR-0043 | `src/__tests__/eslint-eval.test.ts`; lint; `src/lib/__tests__/csp.test.ts` | — |
| 1.3.3 | 2 | Data sanitised before a dangerous context | Met | Log output is redacted and scrubbed, and strings are cut at 4,096 characters (`src/lib/logger.ts:63-66`, `:84-104`). Error text shown to users is stripped and cut (`src/services/api/handleApiError.ts:97-99`, `src/components/ui/ErrorMessage.tsx:39`). A session's `User-Agent` is shown as text, never as a name its sender chose (`src/features/auth/browser-name.ts:43-51`) | ADR-0027 | `src/lib/__tests__/logger.test.ts`, `src/lib/__tests__/sanitizeErrorMessage.test.ts` | — |
| 1.3.4 | 2 | User-supplied SVG sanitised | N/A | No user-supplied SVG; no file found | — | nothing enforces it (N/A) | — |
| 1.3.5 | 2 | User-supplied Markdown, CSS or templates sanitised or disabled | N/A | No user-supplied markup or style sheet is rendered; a category colour is one value, graded at 1.2.1. No file found | — | nothing enforces it (N/A) | — |
| 1.3.6 | 2 | SSRF: untrusted destinations validated against an allowlist | Met | The proxy reaches only the configured API base: segments are opaque and the result is checked under the base (`src/lib/auth-paths.ts:169-190`, `src/app/api/proxy/[...path]/route.ts:147-154`). Server-side calls go to loopback (`src/lib/env.ts:226`). `next.config.ts` allows no remote image host | — | `src/lib/__tests__/auth-paths.test.ts`, `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/lib/__tests__/auth-refresh.test.ts` | — |
| 1.3.7 | 2 | No template built from untrusted input | N/A | No server-side templating; no file found | — | nothing enforces it (N/A) | — |
| 1.3.8 | 2 | JNDI input sanitised | N/A | No JNDI; no file found | — | nothing enforces it (N/A) | — |
| 1.3.9 | 2 | memcache input sanitised | N/A | No memcache; no file found | — | nothing enforces it (N/A) | — |
| 1.3.10 | 2 | Format strings sanitised | N/A | The logger takes structured fields, not format strings (`src/lib/logger.ts:187`) | ADR-0027 | nothing enforces it (N/A) | — |
| 1.3.11 | 2 | SMTP or IMAP input sanitised | N/A | No mail is sent from this app; owned by lakira-backend. No file found | — | nothing enforces it (N/A) | — |

### V1.4 Memory, String, and Unmanaged Code

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.4.1 | 2 | Memory-safe strings and copies | N/A | Managed runtime (Node, the browser); no unmanaged code in `src/`. No file found | — | nothing enforces it (N/A) | — |
| 1.4.2 | 2 | Integer overflow prevented | N/A | JavaScript numbers do not wrap. The one size taken from a request is compared with a cap, and the bytes read are counted too (`src/lib/read-capped.ts:29-50`) | — | nothing enforces it (N/A) | — |
| 1.4.3 | 2 | Freed memory released, no dangling pointers | N/A | Garbage-collected runtime; no file found | — | nothing enforces it (N/A) | — |

### V1.5 Safe Deserialization

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.5.1 | 1 | XML parsers restrictive, no external entities | N/A | No XML parsing in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 1.5.2 | 2 | Deserialisation of untrusted data is safe | Met | Only `JSON.parse` is used, which creates plain data. A browser report is parsed after a byte cap and then checked against a schema or reduced to known fields (`src/lib/telemetry-intake.ts:60-63`, `src/app/api/observability/client-error/route.ts:41`, `src/app/api/security/csp-report/route.ts:74-77`). A backend error body is capped and rebuilt from an allowlist (`src/lib/proxy-error-body.ts:60-80`) | ADR-0034 | `src/lib/__tests__/telemetry-intake.test.ts`, `src/lib/__tests__/proxy-error-body.test.ts` | — |

## V2 Validation and Business Logic

### V2.1 Validation and Business Logic Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.1.1 | 1 | Documentation defines input validation rules | Met | `.claude/rules/forms-and-validation.md:21-26` says where the rules live and that the server is authoritative. The rules are written in `src/constants/zod-rules.ts:45-101` and compared with the API contract | ADR-0043 | `src/constants/__tests__/zod-rules.test.ts` | — |
| 2.1.2 | 2 | Documentation defines consistency rules for combined items | N/A | Owned by lakira-backend. The forms mirror a few rules, such as password confirmation (`src/types/api/zod-user.schema.ts`) and a deadline after its start (`src/types/api/zod-metric-settings.schema.ts:43-54`) | — | nothing enforces it (N/A) | — |
| 2.1.3 | 2 | Business-logic limits documented, per user and global | N/A | Owned by lakira-backend; the frontend records them in `.claude/rules/data-access.md:86` | — | nothing enforces it (N/A) | — |

### V2.2 Input Validation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.2.1 | 1 | Input validated against business expectations, positively | Partial | Every form validates with zod, and the username, password, email, metric and category rules match the contract (`src/constants/zod-rules.ts:45-101`, `:123-191`). The log form does not: it takes any value from 0 up (`src/features/metric-logs/types.ts:14-16`), while the contract stops at 1,000,000. The backend refuses the rest | ADR-0043 | `src/constants/__tests__/zod-rules.test.ts`, for the rules that match; nothing for the log value | S-48 |
| 2.2.2 | 1 | Validation enforced at a trusted service layer, not the client | Met | The proxy forwards to the backend, which validates every request; client validation is documented as a convenience (`.claude/rules/forms-and-validation.md:21`, `:55`). What this server itself accepts from a browser it validates itself (`src/app/api/observability/client-error/route.ts:29-41`) | — | nothing enforces it | — |
| 2.2.3 | 2 | Combinations of related items are reasonable | N/A | Owned by lakira-backend; the forms mirror it for the user's benefit (`src/types/api/zod-metric-settings.schema.ts:32-54`) | — | nothing enforces it (N/A) | — |

### V2.3 Business Logic Security

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.3.1 | 1 | Business flows run in order, without skipped steps | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 2.3.2 | 2 | Business-logic limits implemented as documented | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 2.3.3 | 2 | Business operations are transactional | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 2.3.4 | 2 | Locking prevents double-booking of limited resources | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |

### V2.4 Anti-automation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.4.1 | 2 | Anti-automation against excessive calls | Partial | Details withheld (`SECURITY.md`) | ADR-0049, ADR-0050 | nothing enforces it | S-39 |

## V3 Web Frontend Security

V3.1 and V3.6 hold Level 3 requirements only.

### V3.2 Unintended Content Interpretation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3.2.1 | 1 | Responses cannot be rendered in the wrong context | Met | `nosniff` on every path (`next.config.ts:57-58`, `:81-82`); a static CSP on `/api` and `/_next` (`next.config.ts:84-85`). JSON the app writes is typed as JSON (`src/lib/json-response.ts:16-20`), and so is a filtered error body (`src/app/api/proxy/[...path]/route.ts:407-412`) | ADR-0026, ADR-0059 | `src/lib/__tests__/csp.test.ts`, for the CSP; nothing for `nosniff` | — |
| 3.2.2 | 1 | Text rendered with safe functions, not as HTML | Met | React renders text nodes; `dangerouslySetInnerHTML` fails lint (`eslint.config.mjs:213`); no `innerHTML`, `insertAdjacentHTML` or `document.write` in `src/` | ADR-0028 | lint: `react/no-danger`, which sees JSX only | — |

### V3.3 Cookie Setup

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3.3.1 | 1 | Cookies are `Secure`, with a `__Host-` or `__Secure-` prefix | Met | The access cookie is `__Host-lakira_token` and the refresh cookie `__Secure-lakira_refresh` (`src/constants/app.ts:32`, `:79`). Both are `Secure` wherever they are set (`src/constants/app.ts:48`, `src/lib/auth-refresh.ts:352`, `src/app/api/proxy/[...path]/route.ts:440`). The old names are only expired (`src/proxy.ts:78-84`) | ADR-0062 | `src/__tests__/cookie-names.test.ts`, `src/lib/__tests__/auth-refresh.test.ts` | — |
| 3.3.2 | 2 | `SameSite` set per the cookie's purpose | Met | `Lax` on the access cookie, for top-level navigation; `Strict` on the refresh cookie, used only by this origin's `/api` (`src/constants/app.ts:47`, `src/lib/auth-refresh.ts:351`, `src/app/api/proxy/[...path]/route.ts:439`; `.claude/rules/security.md:22-25`) | ADR-0056 | `src/lib/__tests__/auth-refresh.test.ts`, for `Strict`; nothing for `Lax` | — |
| 3.3.3 | 2 | `__Host-` prefix unless shared with other hosts | Partial | The access cookie has it (`src/constants/app.ts:32`). The refresh cookie has `__Secure-` (`src/constants/app.ts:79`): `__Host-` needs `Path=/`, which would send the refresh token with every page. Accepted in ADR-0062, which grades it the same way | ADR-0062 | `src/__tests__/cookie-names.test.ts` | S-14 |
| 3.3.4 | 2 | Session cookies are `HttpOnly`, sent only by `Set-Cookie` | Met | `httpOnly` on both (`src/constants/app.ts:46`, `src/lib/auth-refresh.ts:350`, `src/app/api/proxy/[...path]/route.ts:438`). The proxy takes the token out of the body of all five operations that issue one, and refuses a body that holds it elsewhere (`src/app/api/proxy/[...path]/route.ts:357-378`, `src/lib/auth-refresh.ts:400-419`) | ADR-0025 | `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/lib/__tests__/auth-paths.test.ts` | — |

### V3.4 Browser Security Mechanism Headers

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3.4.1 | 1 | HSTS on every response, at least a year, subdomains at L2 | Met | `max-age=63072000; includeSubDomains; preload` (`next.config.ts:53-54`) on `/(.*)` (`:81-82`) | — | nothing enforces it | — |
| 3.4.2 | 1 | `Access-Control-Allow-Origin` fixed, or validated against an allowlist | Met | The app sets no CORS header, and the proxy removes every `access-control-*` header from a backend response, by prefix (`src/app/api/proxy/[...path]/route.ts:342-344`). No other route relays a response's headers | ADR-0057 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 3.4.3 | 2 | A CSP that limits script, with `object-src 'none'` and `base-uri 'none'` | Partial | Per-request nonce and `'strict-dynamic'` (`src/lib/csp.ts:58`), `object-src 'none'` (`:76`); a static policy elsewhere (`next.config.ts:26-41`). `base-uri` is `'self'` in both (`src/lib/csp.ts:78`, `next.config.ts:37`), where the requirement names `'none'`. Inline style stays allowed, by decision (`src/lib/csp.ts:72`) | ADR-0026, ADR-0030 | `src/lib/__tests__/csp.test.ts`, e2e (csp) | S-49 |
| 3.4.4 | 2 | `X-Content-Type-Options: nosniff` on every response | Met | `next.config.ts:57-58`, applied to `/(.*)` (`:81-82`) | — | nothing enforces it | — |
| 3.4.5 | 2 | A referrer policy that does not leak to third parties | Met | `Referrer-Policy: strict-origin-when-cross-origin` on every path (`next.config.ts:45-46`, `:81-82`): another origin gets no path and no query | — | nothing enforces it | — |
| 3.4.6 | 2 | `frame-ancestors` on every response | Met | `frame-ancestors 'self'` in both policies (`src/lib/csp.ts:77`, `next.config.ts:36`); `X-Frame-Options: SAMEORIGIN` too (`next.config.ts:65-66`) | ADR-0026 | `src/lib/__tests__/csp.test.ts` | — |

### V3.5 Browser Origin Separation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3.5.1 | 1 | Without preflight reliance, sensitive requests are checked to come from the app | Met | A `POST`, `PUT`, `PATCH` or `DELETE` must be `same-origin` or `none` by `Sec-Fetch-Site`, or name this host in `Origin` (`src/lib/request-origin.ts:49-59`). The proxy checks before the session and the body (`src/app/api/proxy/[...path]/route.ts:158-161`), sign-out before anything else (`src/app/api/auth/logout/route.ts:52-55`). The other `POST` routes take browser reports and use no session | ADR-0056 | `src/lib/__tests__/request-origin.test.ts`, `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/app/api/auth/logout/__tests__/route.test.ts` | — |
| 3.5.2 | 1 | With preflight reliance, no sensitive call works without a preflight | Met | The app does not rely on the preflight: the origin check judges a state-changing request whatever its content type, one with no body included (`src/app/api/proxy/[...path]/route.ts:158-161`) | ADR-0056 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 3.5.3 | 1 | Sensitive functionality uses unsafe methods, not `GET` | Partial | State changes go through `POST`, `PUT`, `PATCH` and `DELETE`, and every form posts (`eslint.config.mjs:83-89`). The exception is revival, a `GET` because a redirected navigation is one: it rotates the refresh token (`src/app/api/auth/revive/route.ts:115-167`, `:173`). It relies on the cookie's `SameSite=Strict` and does not read `Sec-Fetch-*` | ADR-0056, ADR-0058 | lint and `src/__tests__/eslint-form-method.test.ts`, for forms; nothing for the methods | S-54 |
| 3.5.4 | 2 | Separate applications on separate hostnames | N/A | Deployment is not provisioned (#194); the design puts the backend on its own host (ADR-0047). No file found | ADR-0047 | nothing enforces it (N/A) | — |
| 3.5.5 | 2 | `postMessage` messages from untrusted origins discarded | N/A | No `message` listener and no `postMessage` call in `src/`; no file found | — | nothing enforces it (N/A) | — |

### V3.7 Other Browser Security Considerations

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3.7.1 | 2 | Only supported client-side technologies | Met | React 19 and Next 16 (`package.json:67-71`); no plugin technology, and `object-src 'none'` blocks one (`src/lib/csp.ts:76`) | — | `src/lib/__tests__/csp.test.ts`, for plugins | — |
| 3.7.2 | 2 | Automatic redirects to other hosts only to an allowlist | Met | No redirect names another host. A return path that resolves to another origin is dropped (`src/lib/routes.ts:65-75`) for the sign-in pages (`src/app/(auth)/login/page.tsx:30`, `src/features/auth/components/LoginForm.tsx:27`, `:48`), the gate (`src/proxy.ts:126`) and revival (`src/app/api/auth/revive/route.ts:164`) | — | `src/lib/__tests__/routes.test.ts`, `src/app/api/auth/revive/__tests__/route.test.ts` | — |

## V4 API and Web Service

### V4.1 Generic Web Service Security

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4.1.1 | 1 | Every body has a matching `Content-Type` with a charset | Partial | The JSON the proxy and sign-out write names `charset=utf-8` (`src/lib/json-response.ts:7`, `:16-20`), as does a filtered error body (`src/app/api/proxy/[...path]/route.ts:409`) and the revive page (`src/app/api/auth/revive/route.ts:78`). Two types that Next writes have none: the sitemap's `application/xml` (`src/app/sitemap.ts`) and `text/x-component`, its answer to a client-side navigation | ADR-0059 | `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/lib/__tests__/json-response.test.ts`, for the app's own answers | S-50 |
| 4.1.2 | 2 | Only user-facing endpoints redirect HTTP to HTTPS | N/A | TLS and any redirect live in the reverse proxy, not provisioned (#194); no file found | ADR-0047 | nothing enforces it (N/A) | — |
| 4.1.3 | 2 | Headers set by an intermediary cannot be overridden by the user | Met | The proxy drops the browser's `X-Forwarded-*`, by prefix, and its `X-Real-IP`, `Forwarded` and `x-request-id` (`src/app/api/proxy/[...path]/route.ts:66-78`, `:180-184`). It writes the address, the request id and the scheme itself (`:189-200`); the address is the rightmost entry, the reverse proxy's (`src/lib/client-address.ts:21-32`). Holds while the app is reached through that proxy only | ADR-0049, ADR-0059, ADR-0064 | `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/lib/__tests__/client-address.test.ts` | — |

### V4.2 HTTP Message Structure Validation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4.2.1 | 2 | Every component frames messages correctly (no request smuggling) | N/A | Framing is done by Node's HTTP stack and the reverse proxy, neither of which is this code. The proxy passes on no `content-length` from the browser (`src/app/api/proxy/[...path]/route.ts:69`), sends a body it has read whole (`:213`, `:240-243`), and drops the backend's `content-length` and `transfer-encoding` (`:328-330`) | ADR-0047 | nothing enforces it (N/A) | — |

### V4.3 GraphQL

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4.3.1 | 2 | GraphQL query cost limited | N/A | No GraphQL; no file found | — | nothing enforces it (N/A) | — |
| 4.3.2 | 2 | GraphQL introspection disabled in production | N/A | No GraphQL; no file found | — | nothing enforces it (N/A) | — |

### V4.4 WebSocket

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4.4.1 | 1 | WebSockets over TLS | N/A | No WebSocket in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 4.4.2 | 2 | WebSocket handshake checks `Origin` | N/A | No WebSocket; no file found | — | nothing enforces it (N/A) | — |
| 4.4.3 | 2 | Dedicated WebSocket tokens meet session rules | N/A | No WebSocket; no file found | — | nothing enforces it (N/A) | — |
| 4.4.4 | 2 | WebSocket tokens obtained through the authenticated session | N/A | No WebSocket; no file found | — | nothing enforces it (N/A) | — |

## V5 File Handling

No upload or download path exists in `src/`: no file input, `FormData`, `Content-Disposition` or
object URL. The one `Blob` is the web-vitals beacon's body
(`src/app/_components/WebVitalsReporter.tsx:32`). Every row is N/A for that reason.

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 5.1.1 | 2 | Documentation defines permitted file types and sizes | N/A | No file handling; no file found | — | nothing enforces it (N/A) | — |
| 5.2.1 | 1 | Only files of a processable size accepted | N/A | No upload; no file found. The cap on request bodies is not a file control (`src/app/api/proxy/[...path]/route.ts:111`) | — | nothing enforces it (N/A) | — |
| 5.2.2 | 1 | File extension and content checked | N/A | No upload; no file found | — | nothing enforces it (N/A) | — |
| 5.2.3 | 2 | Archives checked before decompression | N/A | No upload; no file found | — | nothing enforces it (N/A) | — |
| 5.3.1 | 1 | Uploaded files never executed | N/A | No upload; no file found | — | nothing enforces it (N/A) | — |
| 5.3.2 | 1 | File paths built from trusted data | N/A | No file operation on request data; only test helpers read files (`src/test-utils/`) | — | nothing enforces it (N/A) | — |
| 5.4.1 | 2 | Downloads name their file in `Content-Disposition` | N/A | No download; no file found | — | nothing enforces it (N/A) | — |
| 5.4.2 | 2 | Served file names encoded | N/A | No download; no file found | — | nothing enforces it (N/A) | — |
| 5.4.3 | 2 | Untrusted files scanned before serving | N/A | No download; no file found | — | nothing enforces it (N/A) | — |

## V6 Authentication

The backend owns authentication: passwords, their policy, recovery and any second factor. The
frontend owns the forms, how credentials and tokens travel, and what it documents.

### V6.1 Authentication Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.1.1 | 1 | Documentation defines anti-automation for brute force and stuffing | N/A | Owned by lakira-backend; the frontend records the limits it meets in `.claude/rules/data-access.md:86` | — | nothing enforces it (N/A) | — |
| 6.1.2 | 2 | A list of context-specific words to forbid in passwords | N/A | Owned by lakira-backend; the frontend has no part | — | nothing enforces it (N/A) | — |
| 6.1.3 | 2 | Every authentication pathway documented with its controls | Met | One pathway, email and password through the proxy. The open paths are documented (`docs/reference/routes-and-proxy.md:108-110`, `.claude/rules/security.md:48`), and the token-issuing operations are listed (`src/lib/auth-paths.ts:91-97`) | ADR-0025 | `src/lib/__tests__/auth-paths.test.ts` | — |

### V6.2 Password Security

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.2.1 | 1 | Passwords at least 8 characters | Met | New passwords need 8 characters on registration, reset and change (`src/constants/zod-rules.ts:67`, `:94-96`; `src/types/api/zod-user.schema.ts:18`, `:62`, `:83`), as in the contract (`docs/reference/api/lakira-backend-openapi.json:2092`, `:387`). Sign-in takes 6, for passwords set before the change | — | `src/constants/__tests__/zod-rules.test.ts` | — |
| 6.2.2 | 1 | Users can change their password | Met | A form on the Account page (`src/app/(app)/account/page.tsx:122`, `src/features/auth/components/ChangePasswordForm.tsx:103-171`) | — | `src/features/auth/components/__tests__/ChangePasswordForm.int.test.tsx`, `src/app/(app)/account/__tests__/AccountPage.int.test.tsx` | — |
| 6.2.3 | 1 | Changing a password requires the current one | Met | The form asks for the current password (`src/features/auth/components/ChangePasswordForm.tsx:122-133`) and sends nothing without it (`src/types/api/zod-user.schema.ts:77`, `:82`). lakira-backend checks it | — | `src/features/auth/components/__tests__/ChangePasswordForm.int.test.tsx` | — |
| 6.2.4 | 1 | New passwords checked against the top 3000 | N/A | Owned by lakira-backend; the frontend has no part | — | nothing enforces it (N/A) | — |
| 6.2.5 | 1 | No composition rules | Met | The client checks length only (`src/constants/zod-rules.ts:94-99`) | — | `src/constants/__tests__/zod-rules.test.ts` | — |
| 6.2.6 | 1 | Password fields use `type=password` | Met | Every password field: `src/features/auth/components/LoginForm.tsx:132`, `src/features/auth/components/RegisterForm.tsx:138`, `:160`, `src/features/auth/components/ResetPasswordForm.tsx:106`, `:123`, `src/features/auth/components/ChangePasswordForm.tsx:126`, `:139`, `:156`, `src/features/auth/components/ChangeEmailForm.tsx:130`, `src/features/auth/components/EndSessionDialog.tsx:168`, `src/features/organizations/components/ChangeRoleDialog.tsx:268`. A button shows the text on request (`src/components/ui/TextField.tsx:102`) | — | The sign-in field only: CI `e2e` (`cypress/e2e/csp/public-pages.cy.ts`). Nothing enforces the others | — |
| 6.2.7 | 1 | Paste and password managers permitted | Met | No paste handler in `src/`. `autoComplete` is `current-password` or `new-password` (`src/features/auth/components/LoginForm.tsx:128`, `src/features/auth/components/RegisterForm.tsx:139`, `:161`, `src/features/auth/components/ResetPasswordForm.tsx:109`, `:126`, `src/features/auth/components/ChangePasswordForm.tsx:128`, `:142`, `:159`) | — | `src/features/auth/components/__tests__/auth-form-autocomplete.test.tsx` | — |
| 6.2.8 | 1 | Password verified exactly as received, untruncated | Met | The frontend's part: neither password rule trims, truncates or changes the value (`src/constants/zod-rules.ts:91-99`), and the proxy forwards the body's bytes as sent (`src/app/api/proxy/[...path]/route.ts:213`, `:240-241`). lakira-backend verifies it | ADR-0055 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` for the forwarded bytes; nothing enforces the schema | — |
| 6.2.9 | 2 | Passwords of at least 64 characters permitted | Partial | A password may hold 72 bytes (`src/constants/zod-rules.ts:58-68`, `:97`), the limit of lakira-backend's bcrypt, which the contract states. 64 plain characters fit; 64 accented letters or emoji do not | — | `src/constants/__tests__/zod-rules.test.ts` | S-51 |
| 6.2.10 | 2 | No periodic rotation required | Met | Nothing in the app expires a password; no file found | — | nothing enforces it | — |
| 6.2.11 | 2 | The context-specific word list is applied | N/A | Owned by lakira-backend; the frontend has no part | — | nothing enforces it (N/A) | — |
| 6.2.12 | 2 | New passwords checked against breached sets | N/A | Owned by lakira-backend; the frontend has no part | — | nothing enforces it (N/A) | — |

### V6.3 General Authentication Security

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.3.1 | 1 | Brute-force and stuffing defences per the documentation | Met | The frontend's part. The proxy names the client's address, which a browser cannot choose (`src/lib/client-address.ts:21-32`, `src/app/api/proxy/[...path]/route.ts:186-190`), and sends a refused sign-in on as it is, with no retry by the client (`src/services/api/api.ts:40-46`). The limits are lakira-backend's | ADR-0049, ADR-0077 | `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/features/auth/components/__tests__/RegisterForm.int.test.tsx` | — |
| 6.3.2 | 1 | No default accounts | Met | No account or credential for a deployed system in the repository. The stack tests register their own users (`cypress/support/stack.ts:86`); `gitleaks` scans the full history (`.github/workflows/test.yml:414`) | — | CI: `secret-scan` | — |
| 6.3.3 | 2 | Multi-factor authentication, or a combination of factors | N/A | Owned by lakira-backend, which offers none; no file found | — | nothing enforces it (N/A) | — |
| 6.3.4 | 2 | No undocumented authentication pathway | Met | Every unauthenticated backend path is listed (`src/lib/auth-paths.ts:69-79`) and compared with the contract; any other path needs a session (`src/app/api/proxy/[...path]/route.ts:174-177`) | ADR-0053 | `src/lib/__tests__/auth-paths.test.ts` | — |

### V6.4 Authentication Factor Lifecycle and Recovery

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.4.1 | 1 | Initial passwords and activation codes random and short-lived | N/A | Owned by lakira-backend (verification, reset and email-change tokens) | — | nothing enforces it (N/A) | — |
| 6.4.2 | 1 | No password hints or secret questions | Met | None in any form under `src/features/auth/components/`; no file found | — | nothing enforces it | — |
| 6.4.3 | 2 | Password reset does not bypass any second factor | Met | The frontend's part. The same answer shows whether or not the address has an account (`src/features/auth/components/ForgotPasswordForm.tsx:46-58`), and a reset does not sign the user in (`src/features/auth/components/ResetPasswordForm.tsx:73-87`). No second factor exists to bypass. The token is lakira-backend's | — | `src/features/auth/components/__tests__/ForgotPasswordForm.int.test.tsx`, `src/features/auth/components/__tests__/ResetPasswordForm.int.test.tsx` | — |
| 6.4.4 | 2 | A lost factor needs identity proofing to replace | N/A | No second factor; no file found | — | nothing enforces it (N/A) | — |

### V6.5 General Multi-factor Authentication Requirements

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.5.1 | 2 | One-time codes usable once | N/A | No multi-factor authentication; no file found | — | nothing enforces it (N/A) | — |
| 6.5.2 | 2 | Low-entropy lookup secrets hashed | N/A | No multi-factor authentication; no file found | — | nothing enforces it (N/A) | — |
| 6.5.3 | 2 | Codes and seeds from a CSPRNG | N/A | No multi-factor authentication; no file found | — | nothing enforces it (N/A) | — |
| 6.5.4 | 2 | Codes of at least 20 bits | N/A | No multi-factor authentication; no file found | — | nothing enforces it (N/A) | — |
| 6.5.5 | 2 | Codes have a defined lifetime | N/A | No multi-factor authentication; no file found | — | nothing enforces it (N/A) | — |

### V6.6 Out-of-Band Authentication Mechanisms

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.6.1 | 2 | SMS or phone OTP only to a validated number | N/A | No out-of-band authentication; no file found | — | nothing enforces it (N/A) | — |
| 6.6.2 | 2 | Out-of-band codes bound to their request | N/A | No out-of-band authentication; no file found | — | nothing enforces it (N/A) | — |
| 6.6.3 | 2 | Out-of-band codes rate-limited | N/A | No out-of-band authentication; no file found | — | nothing enforces it (N/A) | — |

### V6.8 Authentication with an Identity Provider

V6.7 holds Level 3 requirements only.

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.8.1 | 2 | Identities cannot be spoofed across identity providers | N/A | No identity provider; no file found | — | nothing enforces it (N/A) | — |
| 6.8.2 | 2 | Signatures on assertions always validated | N/A | No assertions from an identity provider. The app's own JWT is verified by the backend, not here (V9). No file found | — | nothing enforces it (N/A) | — |
| 6.8.3 | 2 | SAML assertions used once | N/A | No SAML; no file found | — | nothing enforces it (N/A) | — |
| 6.8.4 | 2 | Required authentication strength verified from the IdP | N/A | No identity provider; no file found | — | nothing enforces it (N/A) | — |

## V7 Session Management

### V7.1 Session Management Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7.1.1 | 2 | Inactivity timeout and absolute lifetime documented, with justification | Met | Both limits are documented: 14 days unused, or 30 days from the sign-in (`.claude/rules/security.md:27`, `docs/reference/routes-and-proxy.md:135-138`). The reasons, and how they compare with NIST SP 800-63B, are in lakira-backend's ADR-0130 | — | nothing enforces it | — |
| 7.1.2 | 2 | Concurrent sessions per account documented | N/A | Owned by lakira-backend; the frontend has no part | — | nothing enforces it (N/A) | — |
| 7.1.3 | 2 | Federated session systems documented | N/A | No federation; no file found | — | nothing enforces it (N/A) | — |

### V7.2 Fundamental Session Management Security

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7.2.1 | 1 | Session tokens verified by a trusted backend | Met | Every proxied call carries the token to the backend, which verifies it (`src/app/api/proxy/[...path]/route.ts:202-203`, `:227-229`). The edge gate reads `exp` only, to pick a page (`src/proxy.ts:104-106`, `src/lib/jwt.ts:72-79`) | ADR-0025 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 7.2.2 | 1 | Dynamically generated tokens, not static secrets | Met | Tokens are issued per sign-in by the backend and stored per browser (`src/app/api/proxy/[...path]/route.ts:358-378`, `:436-453`). No API key in `src/` | ADR-0025 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 7.2.3 | 1 | Reference tokens random, 128 bits or more | N/A | Owned by lakira-backend, which generates the refresh token; the frontend only stores it | — | nothing enforces it (N/A) | — |
| 7.2.4 | 1 | A new token on each authentication, the old one ended | Partial | Details withheld (`SECURITY.md`) | ADR-0025, ADR-0066 | nothing enforces it | S-40 |

### V7.3 Session Timeout

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7.3.1 | 2 | An inactivity timeout enforced | Met | lakira-backend ends a session after 14 days unused. The frontend's part: a refused refresh clears both cookies, in the proxy (`src/app/api/proxy/[...path]/route.ts:459-477`) and on a page load (`src/app/api/auth/revive/route.ts:144-159`) | ADR-0054 | `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/app/api/auth/revive/__tests__/route.test.ts` (the frontend's part) | — |
| 7.3.2 | 2 | An absolute maximum session lifetime enforced | Met | lakira-backend ends a session 30 days after its sign-in, however much it is used. The frontend's part is as in 7.3.1; a cookie kept longer is refused at its next refresh (`src/constants/app.ts:112-118`) | ADR-0054 | `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/app/api/auth/revive/__tests__/route.test.ts` (the frontend's part) | — |

### V7.4 Session Termination

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7.4.1 | 1 | A terminated session cannot be used again | Partial | Details withheld (`SECURITY.md`) | — | nothing enforces it | S-40 |
| 7.4.2 | 1 | Sessions end when an account is disabled or deleted | N/A | Owned by lakira-backend. A session it refuses is cleared here, as in 7.3.1 | — | nothing enforces it (N/A) | — |
| 7.4.3 | 2 | Option to end other sessions after a factor change | Met | lakira-backend ends every other session when a password is changed or reset. The frontend says so (`src/features/auth/components/ChangePasswordForm.tsx:27`), stores the new refresh cookie this session goes on with (`src/app/api/proxy/[...path]/route.ts:436-444`), and offers to end all the others at any time (`src/features/auth/components/SessionsCard.tsx:125-131`) | — | `src/features/auth/components/__tests__/ChangePasswordForm.int.test.tsx`, `src/features/auth/components/__tests__/SessionsCard.int.test.tsx`, `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 7.4.4 | 2 | Sign-out visible on every authenticated page | Met | In the sidebar from `lg` up (`src/components/layout/Sidebar.tsx:33`). Below it, on the Account page (`src/app/(app)/account/page.tsx:126-135`, and `:57` when the profile fails), one tap from the bottom bar of every signed-in page | ADR-0033 | `src/components/layout/__tests__/Layout.int.test.tsx`, `src/app/(app)/account/__tests__/AccountPage.int.test.tsx` | — |
| 7.4.5 | 2 | Administrators can end a user's or every session | N/A | Owned by lakira-backend; the app has no application-administrator screen | — | nothing enforces it (N/A) | — |

### V7.5 Defenses Against Session Abuse

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7.5.1 | 2 | Re-authentication before changing sensitive account attributes | Met | Changing the password or the email address asks for the current password (`src/features/auth/components/ChangePasswordForm.tsx:122-133`, `src/features/auth/components/ChangeEmailForm.tsx:126-137`; `src/types/api/zod-user.schema.ts:82`, `:93`), as does making someone an owner (`src/features/organizations/components/ChangeRoleDialog.tsx:80`, `:264-274`). lakira-backend checks it | — | `src/features/auth/components/__tests__/ChangePasswordForm.int.test.tsx`, `src/features/auth/components/__tests__/ChangeEmailForm.int.test.tsx`, `src/features/organizations/components/__tests__/MemberList.int.test.tsx` | — |
| 7.5.2 | 2 | Users can view and end their active sessions | Met | The Account page lists the open sessions (`src/features/auth/components/SessionsCard.tsx:89-111`) and ends one or all the others (`:98-106`, `:125-131`) after the current password (`src/features/auth/components/EndSessionDialog.tsx:164-176`) | ADR-0073, ADR-0075 | `src/features/auth/components/__tests__/SessionsCard.int.test.tsx`; nightly CI `frontend-stack-e2e` (`cypress/e2e/stack/sessions.cy.ts`) | — |

### V7.6 Federated Re-authentication

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7.6.1 | 2 | Lifetimes between relying parties and the IdP behave as documented | N/A | No federation; no file found | — | nothing enforces it (N/A) | — |
| 7.6.2 | 2 | A session is created only by an explicit user action | Met | Sessions are created only by the sign-in and registration forms, through the proxy (`src/app/api/proxy/[...path]/route.ts:358-378`). Revival renews one that exists, and does nothing without its refresh cookie (`src/app/api/auth/revive/route.ts:122-127`). Opening an emailed link signs nobody in | ADR-0025, ADR-0056 | `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/app/api/auth/revive/__tests__/route.test.ts` | — |

## V8 Authorization

The backend owns authorisation. The frontend's part is that it makes no authorisation decision of
its own and denies unauthenticated requests by default.

### V8.1 Authorization Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8.1.1 | 1 | Function and data-level access rules documented | Met | The frontend's part is documented: deny by default (`.claude/rules/security.md:46-48`), and what each role is offered (`docs/explanation/decisions/adr-0090-a-page-offers-what-the-users-role-allows.md:19-28`). The access rules are lakira-backend's | ADR-0053, ADR-0090 | nothing enforces it | — |
| 8.1.2 | 2 | Field-level access rules documented | N/A | Owned by lakira-backend; the frontend has no part | — | nothing enforces it (N/A) | — |

### V8.2 General Authorization Design

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8.2.1 | 1 | Function-level access only with explicit permission | N/A | Owned by lakira-backend. The frontend hides what a role may not do (`src/features/organizations/roles.ts:15-19`), which is not a control (ADR-0090) | ADR-0090 | nothing enforces it (N/A) | — |
| 8.2.2 | 1 | Data-level access only with explicit permission (IDOR, BOLA) | N/A | Owned by lakira-backend; the frontend has no part | — | nothing enforces it (N/A) | — |
| 8.2.3 | 2 | Field-level access only with explicit permission (BOPLA) | N/A | Owned by lakira-backend; the frontend has no part | — | nothing enforces it (N/A) | — |

### V8.3 Operation Level Authorization

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8.3.1 | 1 | Authorisation enforced at a trusted layer, not the client | Met | The frontend decides no access. The proxy refuses a request without a session by default (`src/app/api/proxy/[...path]/route.ts:174-177`), and the backend decides the rest. The role only chooses what the Organization page offers (`src/app/(app)/organization/_components/OrganizationPageClient.tsx:60-84`, `src/features/organizations/roles.ts:10-19`) | ADR-0053, ADR-0090 | `src/lib/__tests__/auth-paths.test.ts`, `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |

### V8.4 Other Authorization Considerations

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8.4.1 | 2 | Cross-tenant controls in multi-tenant applications | Met | The frontend's part. Every query key for an organization's data starts with its id (`src/features/metrics/keys.ts:48`, `src/features/organizations/keys.ts:8`), and a switch loads a new document, which empties every cache (`src/features/organizations/hooks/switch-organization.mutation.ts:29`, `src/lib/hard-navigate.ts:11-13`). The data is lakira-backend's | ADR-0015, ADR-0020 | `src/features/__tests__/key-tenant-scoping.test.ts` (a new key is added to its list by hand), `src/features/organizations/components/__tests__/OrganizationSwitcher.int.test.tsx` | — |

## V9 Self-contained Tokens

The backend issues and verifies the JWT. The frontend reads three claims without verifying them:
`exp` at the edge gate (`src/lib/jwt.ts:72-79`), `organizationId` for the cache keys
(`src/app/(app)/layout.tsx:26`, `src/services/api/serverHeaders.ts:46-52`), and `id` for a keyed hash
in the log lines (`src/lib/log-context.ts:54`). It decides no access from any of them.

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 9.1.1 | 1 | Token contents accepted only after the signature is validated | Met | Every request that acts on the token reaches the backend, which validates it (`src/app/api/proxy/[...path]/route.ts:202-203`). The unverified reads choose a page, a cache key or a log field only (`src/lib/jwt.ts:72-79`, `src/app/(app)/layout.tsx:26`, `src/services/api/serverHeaders.ts:46-52`, `src/lib/log-context.ts:54`) | ADR-0025, ADR-0063 | nothing enforces it: `src/lib/__tests__/jwt.test.ts` covers the reader, not its use | — |
| 9.1.2 | 1 | Only allowlisted algorithms create and verify tokens | N/A | Owned by lakira-backend, the only signer and verifier | — | nothing enforces it (N/A) | — |
| 9.1.3 | 1 | Verification keys come from trusted, pre-configured sources | N/A | Owned by lakira-backend; the frontend holds no key | — | nothing enforces it (N/A) | — |
| 9.2.1 | 1 | Tokens accepted only within their validity span | Met | The edge gate treats a missing, non-numeric or past `exp` as unusable (`src/lib/jwt.ts:72-79`), and the proxy stores no token that has expired (`src/lib/auth-refresh.ts:412-413`). The backend enforces it with authority | — | `src/lib/__tests__/jwt.test.ts`, `src/__tests__/proxy.test.ts` | — |
| 9.2.2 | 2 | The token's type and purpose checked before use | N/A | Owned by lakira-backend; the frontend has no part | — | nothing enforces it (N/A) | — |
| 9.2.3 | 2 | Only tokens meant for this service (audience) accepted | N/A | Owned by lakira-backend; the frontend has no part | — | nothing enforces it (N/A) | — |
| 9.2.4 | 2 | One issuer key across audiences means an audience claim | N/A | Owned by lakira-backend; the frontend has no part | — | nothing enforces it (N/A) | — |

## V10 OAuth and OIDC

No OAuth or OpenID Connect client, server or flow exists in `src/`. Every row is N/A for that
reason.

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10.1.1 | 2 | Generic OAuth and OIDC Security | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.1.2 | 2 | Generic OAuth and OIDC Security | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.2.1 | 2 | OAuth Client | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.2.2 | 2 | OAuth Client | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.3.1 | 2 | OAuth Resource Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.3.2 | 2 | OAuth Resource Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.3.3 | 2 | OAuth Resource Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.3.4 | 2 | OAuth Resource Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.4.1 | 1 | OAuth Authorization Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.4.2 | 1 | OAuth Authorization Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.4.3 | 1 | OAuth Authorization Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.4.4 | 1 | OAuth Authorization Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.4.5 | 1 | OAuth Authorization Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.4.6 | 2 | OAuth Authorization Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.4.7 | 2 | OAuth Authorization Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.4.8 | 2 | OAuth Authorization Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.4.9 | 2 | OAuth Authorization Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.4.10 | 2 | OAuth Authorization Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.4.11 | 2 | OAuth Authorization Server | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.5.1 | 2 | OIDC Client | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.5.2 | 2 | OIDC Client | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.5.3 | 2 | OIDC Client | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.5.4 | 2 | OIDC Client | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.5.5 | 2 | OIDC Client | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.6.1 | 2 | OpenID Provider | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.6.2 | 2 | OpenID Provider | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.7.1 | 2 | Consent Management | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.7.2 | 2 | Consent Management | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 10.7.3 | 2 | Consent Management | N/A | No OAuth or OIDC in `src/`; no file found | — | nothing enforces it (N/A) | — |

## V11 Cryptography

The frontend encrypts and signs nothing: tokens are issued and verified by the backend, and TLS
terminates at the reverse proxy (ADR-0047). It has two cryptographic acts: generating the CSP nonce
(ADR-0026), and computing the log `actor`, an HMAC under `LOG_ACTOR_KEY`, its one key (ADR-0063).

### V11.1 Cryptographic Inventory and Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11.1.1 | 2 | A documented key-management policy and lifecycle | Partial | The one key, `LOG_ACTOR_KEY`, has a documented purpose, generation command and minimum length (`.env.example:60-66`), and a documented effect of rotation (`docs/reference/log-events.md:100-103`). No document says when it is rotated, who may hold it, or how an old one is destroyed | ADR-0063 | `src/lib/__tests__/env.test.ts` (minimum length only) | S-52 |
| 11.1.2 | 2 | A maintained cryptographic inventory | Partial | The key and its algorithm are documented where they are used (`docs/reference/log-events.md:76-83`, `docs/reference/configuration.md:74`), and the nonce in ADR-0026. No single inventory lists the keys, algorithms and certificates | ADR-0026, ADR-0063 | nothing enforces it | S-52 |

### V11.2 Secure Cryptography Implementation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11.2.1 | 2 | Industry-validated cryptographic implementations | Met | The nonce comes from Web Crypto (`src/lib/csp.ts:33`) and the HMAC from `node:crypto` (`src/lib/log-context.ts:2`, `:56`). No hand-written cryptography in `src/` | ADR-0026, ADR-0063 | `src/lib/__tests__/log-context.test.ts` (the HMAC's value); nothing enforces the nonce's source | — |
| 11.2.2 | 2 | Designed for crypto agility | Met | The one algorithm is named in one function (`src/lib/log-context.ts:50-57`) and the key is read from the environment (`src/lib/env.ts:254-257`). Nothing stored depends on either, so both can be replaced without a migration | ADR-0063 | nothing enforces it | — |
| 11.2.3 | 2 | Every primitive gives at least 128 bits of security | Met | HMAC-SHA256 under a key of at least 32 characters, generated as 256 random bits (`.env.example:64`, `src/lib/env.ts:245`), and a 128-bit nonce (`src/lib/csp.ts:24`). The `actor` is cut to 64 bits (`src/lib/log-context.ts:34`): it is a label in the log and authenticates nothing. The length check cannot tell a weak key of 32 characters | ADR-0063 | `src/lib/__tests__/env.test.ts`, `src/lib/__tests__/csp.test.ts` | — |

### V11.3 Encryption Algorithms

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11.3.1 | 1 | No ECB or weak padding | N/A | The frontend encrypts nothing; no file found | — | nothing enforces it (N/A) | — |
| 11.3.2 | 1 | Only approved ciphers and modes | N/A | The frontend encrypts nothing; no file found | — | nothing enforces it (N/A) | — |
| 11.3.3 | 2 | Encrypted data protected against modification | N/A | The frontend encrypts nothing; no file found | — | nothing enforces it (N/A) | — |

### V11.4 Hashing and Hash-based Functions

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11.4.1 | 1 | Only approved hash functions | Met | The only hash in `src/` is SHA-256, inside the log actor's HMAC (`src/lib/log-context.ts:56`) | ADR-0063 | `src/lib/__tests__/log-context.test.ts` | — |
| 11.4.2 | 2 | Passwords stored with an approved password hash | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 11.4.3 | 2 | Collision-resistant hashes for signatures and integrity | N/A | The frontend signs nothing and checks no integrity by hash at run time; the log actor is a label (`src/lib/log-context.ts:33-34`) | — | nothing enforces it (N/A) | — |
| 11.4.4 | 2 | Approved key derivation from passwords | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |

### V11.5 Random Values

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11.5.1 | 2 | Non-guessable values from a CSPRNG, with at least 128 bits (UUIDs do not qualify) | Met | The CSP nonce is 16 bytes from `crypto.getRandomValues` (`src/lib/csp.ts:24`, `:32-35`). The one UUID is the request id, which only joins log lines and need not be unguessable (`src/lib/log-context.ts:124`) | ADR-0026 | `src/lib/__tests__/csp.test.ts` (length and uniqueness, not the source) | — |

### V11.6 Public Key Cryptography

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11.6.1 | 2 | Approved algorithms for key generation and signatures | N/A | No key pair or signature in the frontend; no file found | — | nothing enforces it (N/A) | — |

V11.7 holds Level 3 requirements only.

## V12 Secure Communication

TLS terminates at the reverse proxy on the VPS (`docs/reference/production-image.md`, "Behind the
reverse proxy"), which is not provisioned yet (#194). The rows on TLS configuration are N/A until it is.

### V12.1 General TLS Security Guidance

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 12.1.1 | 1 | Only current TLS versions enabled | N/A | TLS is configured at the reverse proxy, not provisioned (#194); no file found | ADR-0047 | nothing enforces it (N/A) | — |
| 12.1.2 | 2 | Only recommended cipher suites | N/A | As 12.1.1; no file found | ADR-0047 | nothing enforces it (N/A) | — |
| 12.1.3 | 2 | mTLS client certificates validated | N/A | No mTLS; no file found | — | nothing enforces it (N/A) | — |

### V12.2 HTTPS Communication with External Facing Services

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 12.2.1 | 1 | TLS for all client connections, with no fallback | Partial | The app's half holds: HSTS on every response (`next.config.ts:53-54`, `:81-82`) and `Secure` session cookies (`src/constants/app.ts:48`, `src/lib/auth-refresh.ts:349-355`). The listener itself is plain HTTP for the reverse proxy (`Dockerfile:47-48`, `:69`), whose TLS is not provisioned (#194) | ADR-0047, ADR-0048, ADR-0062 | `src/lib/__tests__/auth-refresh.test.ts` (the cookies); nothing enforces HSTS | S-35 |
| 12.2.2 | 1 | Publicly trusted certificates on external services | N/A | Certificates live at the reverse proxy (#194); no file found | ADR-0047 | nothing enforces it (N/A) | — |

### V12.3 General Service to Service Communication Security

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 12.3.1 | 2 | Encrypted transport for every inbound and outbound connection | Partial | In production the backend is refused over plain `http` at any host that is not private (`src/lib/env.ts:152-161`, `:168-184`). By decision, plain `http` stays allowed to a private host, on loopback for server-side calls (`src/lib/env.ts:226`), and from the reverse proxy to the app (`Dockerfile:47-48`) | ADR-0047, ADR-0050, ADR-0068 | `src/lib/__tests__/env.test.ts` | S-22 |
| 12.3.2 | 2 | TLS clients validate server certificates | Met | Outbound calls use Node's `fetch`, which validates certificates by default (`src/app/api/proxy/[...path]/route.ts:244`, `src/lib/auth-refresh.ts:146`, `src/app/api/auth/logout/route.ts:71`). Nothing outside the documents sets `rejectUnauthorized` or `NODE_TLS_REJECT_UNAUTHORIZED` | — | nothing enforces it | — |
| 12.3.3 | 2 | TLS between internal HTTP services, with no fallback | Partial | As 12.3.1: plain `http` is accepted between the two containers on the stack's private network, by decision (`src/lib/env.ts:145-161`). It is refused to any other host | ADR-0047, ADR-0068 | `src/lib/__tests__/env.test.ts` | S-22 |
| 12.3.4 | 2 | Internal TLS uses trusted certificates | N/A | Internal certificates, if any, belong to the VPS stack (#194); no file found | ADR-0047 | nothing enforces it (N/A) | — |

## V13 Configuration

### V13.1 Configuration Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 13.1.1 | 2 | Every communication need documented, external services included | Met | The backend, the loopback calls and the optional Sentry are documented with their variables (`docs/reference/configuration.md:50-74`, `docs/reference/environments.md:22-45`, `docs/reference/log-events.md:127-136`), as is the path of a request (`docs/reference/routes-and-proxy.md`). No user names a destination | ADR-0024, ADR-0050, ADR-0068 | nothing enforces it | — |

### V13.2 Backend Communication Configuration

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 13.2.1 | 2 | Component-to-component calls outside the user session are authenticated | Met | The frontend has no service account. A call to a protected operation carries the user's own token, and the refresh cookie only where the operation takes it (`src/app/api/proxy/[...path]/route.ts:174-177`, `:227-233`, `src/app/api/auth/logout/route.ts:62-64`) | ADR-0025, ADR-0066 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 13.2.2 | 2 | Least-privilege accounts for component communication | Met | The process runs as the unprivileged `node` user (`Dockerfile:68`), cannot write the files it serves (`Dockerfile:59-66`), and holds no backend credential of its own | ADR-0048, ADR-0060 | the `image` CI job (`scripts/image-smoke.sh:99-101`, `:205-218`) | — |
| 13.2.3 | 2 | No default credentials for service authentication | N/A | No service credential exists; no file found | — | nothing enforces it (N/A) | — |
| 13.2.4 | 2 | An allowlist of external systems the app may reach | Met | Outbound calls go only to the configured API base (`src/lib/env.ts:194-213`, `src/lib/auth-paths.ts:169-190`), to this server on loopback (`src/lib/env.ts:226`) and, when set, to Sentry (`src/lib/monitoring/server.ts:22-24`) | ADR-0024, ADR-0050 | `src/lib/__tests__/auth-paths.test.ts` | — |
| 13.2.5 | 2 | The server's outbound requests limited to an allowlist | Met | No destination comes from user input: a path that could leave the API base is refused (`src/lib/auth-paths.ts:169-190`) | — | `src/lib/__tests__/auth-paths.test.ts` | — |

### V13.3 Secret Management

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 13.3.1 | 2 | A secrets-management solution for backend secrets | Partial | The app reads `LOG_ACTOR_KEY` and the optional `SENTRY_DSN` from the environment at run time (`src/lib/env.ts:236-242`, `:254-257`). Neither is in the source or the image: the build context leaves out every `.env` file (`.dockerignore:4-5`) and the history is scanned (`.github/workflows/test.yml:413-414`). Where the deployment creates, keeps and destroys them is not decided (#194) | ADR-0024, ADR-0063 | the `secret-scan` CI job (the source only) | S-52 |
| 13.3.2 | 2 | Least privilege on access to secrets | N/A | Who can read the two secrets is set by the VPS (#194). In the app, each is read in one server-only function (`src/lib/env.ts:236`, `:254`) | — | nothing enforces it (N/A) | — |

### V13.4 Unintended Information Leakage

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 13.4.1 | 1 | No source-control metadata deployed | Met | `.git/` is excluded from the image's build context (`.dockerignore:12`), and the runtime stage copies only the standalone output, the static files and `public/` (`Dockerfile:63-65`) | ADR-0048 | nothing enforces it | — |
| 13.4.2 | 2 | Debug modes off in production | Met | The image sets `NODE_ENV=production` (`Dockerfile:45`). `'unsafe-eval'` and debug logging exist only outside it (`src/lib/csp.ts:59`, `src/lib/logger.ts:192`), and the dummy-data buttons need a build flag the `Dockerfile` does not pass (`src/lib/env.ts:75`, `Dockerfile:17-19`) | ADR-0026 | `src/lib/__tests__/csp.test.ts` (`'unsafe-eval'` only) | — |
| 13.4.3 | 2 | No directory listings | Met | Next serves only built routes and files under `public/`, with no listing. No file found that adds one | — | nothing enforces it | — |
| 13.4.4 | 2 | HTTP `TRACE` not supported in production | Met | The proxy exports `GET`, `POST`, `PUT`, `PATCH`, `DELETE` and `OPTIONS` only (`src/app/api/proxy/[...path]/route.ts:486-491`). The server answers `TRACE` with a bare 500 that reflects nothing, recorded as a known gap (`docs/reference/known-gaps.md:16`) | ADR-0047 | nothing enforces it | — |
| 13.4.5 | 2 | Internal documentation and monitoring endpoints not exposed | Met | `docs/` is not in the image (`.dockerignore:19`), and `public/` holds only icons and `security.txt`. The three telemetry routes only accept reports and answer 204 (`src/app/api/observability/client-error/route.ts:50`, `src/app/api/observability/web-vitals/route.ts:54`) | — | nothing enforces it | — |

## V14 Data Protection

### V14.1 Data Protection Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 14.1.1 | 2 | Sensitive data identified and classified by protection level | Partial | A standing classification exists, with four levels and a table of what is held where (`docs/explanation/data-classification.md:18-38`). It leaves out the tokens in emailed links, other members' names and addresses, waiting invites, and the server's own secrets, `LOG_ACTOR_KEY` and `SENTRY_DSN` | — | nothing enforces it | S-52 |
| 14.1.2 | 2 | Each protection level has documented requirements | Partial | Each level has a one-line rule (`docs/explanation/data-classification.md:18-23`), and the existing protections are listed for the app as a whole (`:40-58`). Encryption, retention and logging are not set out per level, and log retention is undecided (`:62-63`, #194) | ADR-0027, ADR-0059 | nothing enforces it | S-52 |

### V14.2 General Data Protection

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 14.2.1 | 1 | Sensitive data only in bodies and headers, never in URLs | Partial | Details withheld (`SECURITY.md`) | — | nothing enforces it | S-42 |
| 14.2.2 | 2 | Sensitive data not cached in server components | Not met | Details withheld (`SECURITY.md`) | — | nothing enforces it | S-37 |
| 14.2.3 | 2 | Sensitive data not sent to untrusted parties such as trackers | Met | No analytics or tracker in the client; its reports go to this origin (`src/app/_components/WebVitalsReporter.tsx:17`, `src/lib/monitoring/report-client-error.ts:10`). Sentry runs on the server only, with every collection category off and a scrubber on each event (`src/lib/monitoring/server.ts:40-52`) | ADR-0024, ADR-0027 | `src/__tests__/instrumentation.test.ts`, `src/lib/monitoring/__tests__/scrub.test.ts` | — |
| 14.2.4 | 2 | Controls for encryption, retention, logging and privacy of sensitive data | Partial | Details withheld (`SECURITY.md`) | — | nothing enforces it | S-41 |

### V14.3 Client-side Data Protection

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 14.3.1 | 1 | Authenticated data cleared from the client when the session ends | Partial | Details withheld (`SECURITY.md`) | — | nothing enforces it | S-41 |
| 14.3.2 | 2 | `Cache-Control: no-store` on sensitive responses | Met | The proxy sets `private, no-store` on everything it relays (`src/app/api/proxy/[...path]/route.ts:348`) and writes itself (`src/lib/json-response.ts:13-20`), as sign-out does (`src/app/api/auth/logout/route.ts:88`). Revival sends `no-store` (`src/app/api/auth/revive/route.ts:35`, `:79`). Every page renders per request (`src/app/layout.tsx:33`), for which Next sends `no-store` | ADR-0059, ADR-0065 | `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/lib/__tests__/json-response.test.ts`, `src/app/api/auth/revive/__tests__/route.test.ts`; nothing enforces the pages' header | — |
| 14.3.3 | 2 | Browser storage holds no sensitive data beyond session tokens | Met | The app stores the theme only (`src/app/providers.tsx:30`, `src/app/global-error.tsx:41`). The other `localStorage` write, a list mode, is in a hook nothing calls (`src/hooks/useListMode.ts:33`). No `sessionStorage`, IndexedDB or `document.cookie` in `src/`. Tokens are `httpOnly` cookies (`src/constants/app.ts:45-50`) | ADR-0025 | nothing enforces it | — |

## V15 Secure Coding and Architecture

### V15.1 Secure Coding and Architecture Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 15.1.1 | 1 | Risk-based remediation time frames for vulnerable components | Partial | Each severity has a time limit, for production and for development dependencies (`SECURITY.md:45-66`). The requirement also asks for a time frame for updating libraries in general. Actions and the base image are updated weekly (`.github/dependabot.yml:11-26`), but routine npm updates are manual with no interval (`docs/explanation/decisions/adr-0072-dependabot-opens-npm-security-fixes-and-routine-bumps-stay-manual.md:28`, `:53`) | ADR-0067, ADR-0072 | nothing enforces it | S-52 |
| 15.1.2 | 2 | An SBOM of third-party libraries is maintained | Met | CI writes a CycloneDX SBOM of the production image on every run and uploads it (`.github/workflows/test.yml:359-372`). The lockfile lists every npm package with its hash, all from `registry.npmjs.org` (`package-lock.json:1`); it is the inventory for packages that `next build` bundles into the browser's JavaScript | ADR-0061 | CI: `image` | — |
| 15.1.3 | 2 | Resource-demanding functionality identified, with its protections | Partial | Details withheld (`SECURITY.md`) | ADR-0055 | nothing enforces it | S-38 |

### V15.2 Security Architecture and Dependencies

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 15.2.1 | 1 | No component past its remediation time frame | Met | High and critical production advisories fail every pull request (`.github/workflows/test.yml:320-321`), the image scan does the same for the image (`:374-379`), and a nightly run audits every dependency (`.github/workflows/dependency-audit.yml:40-41`). The lockfile holds fixed versions of the packages named in the last fixes. Two `glob` advisories under `@sentry/node` have no compatible fix and are tracked in #458; they are below high, or the gate would fail, and were first reported after 2026-12-21 (commits `ed591ad`, `c00da93`), so no limit in `SECURITY.md:51-56` has passed. Read from the repository; the audit itself is not rerun in this row | ADR-0023, ADR-0061, ADR-0067 | CI: `security`, `image`, `dependency-audit` (high and critical only) | — |
| 15.2.2 | 2 | Defences against loss of availability from resource-demanding functionality | Partial | Details withheld (`SECURITY.md`) | ADR-0055 | nothing enforces it | S-38 |
| 15.2.3 | 2 | Production holds only required functionality, no test code | Met | The runtime image takes only the standalone server, static files and `public` (`Dockerfile:63-65`), and npm, npx, corepack and yarn are removed (`Dockerfile:52-56`). The smoke test fails on a devDependency or a package manager (`scripts/image-smoke.sh:106-113`, `:187-196`). Dummy-data actions are off unless a build flag is set (`src/lib/env.ts:43-46`, `:75`) | ADR-0048, ADR-0060 | CI: `image` (`scripts/image-smoke.sh`) | — |

### V15.3 Defensive Coding

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 15.3.1 | 1 | Only the required subset of an object's fields returned | N/A | Success bodies are the backend's, relayed as sent, less the access token (`src/lib/auth-refresh.ts:400-419`); error bodies are filtered to an allowlist (`src/lib/proxy-error-body.ts:60-80`). Owned by lakira-backend | ADR-0025, ADR-0034 | nothing enforces it (N/A) | — |
| 15.3.2 | 2 | Outbound calls do not follow redirects unless intended | Partial | Details withheld (`SECURITY.md`) | — | nothing enforces it | S-43 |
| 15.3.3 | 2 | Mass assignment prevented | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 15.3.4 | 2 | Proxies pass the user's original address from trusted fields | Met | The rightmost `X-Forwarded-For` entry, the reverse proxy's, and only a bare IP (`src/lib/client-address.ts:21-32`); the browser's own forwarded headers are dropped (`src/app/api/proxy/[...path]/route.ts:66-78`, `:180-190`). It holds while only the reverse proxy reaches the app (`docs/reference/production-image.md:98-100`) | ADR-0049, ADR-0050, ADR-0059 | `src/lib/__tests__/client-address.test.ts`, `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 15.3.5 | 2 | Correct types, and strict equality and comparison | Met | TypeScript runs strict (`tsconfig.json:7`); loose equality appears only as the `== null` idiom (`src/services/api/normalizeApiError.ts:98`). No lint rule forbids it elsewhere (`eqeqeq` is unset) | — | CI: `checks` (typecheck), for types; nothing enforces strict equality | — |
| 15.3.6 | 2 | JavaScript written to prevent prototype pollution | Met | Untrusted error JSON is copied by fixed key names into a new object (`src/lib/proxy-error-body.ts:69-79`); browser reports are reduced to known fields (`src/app/api/security/csp-report/route.ts:51-67`, `src/app/api/observability/client-error/route.ts:29-36`). No recursive merge of untrusted data in `src/` | ADR-0034 | `src/lib/__tests__/proxy-error-body.test.ts` (the allowlist; no case for `__proto__`) | — |
| 15.3.7 | 2 | Defences against HTTP parameter pollution | N/A | The proxy forwards every query parameter as received (`src/app/api/proxy/[...path]/route.ts:163-165`); the backend parses them. Owned by lakira-backend | — | nothing enforces it (N/A) | — |

V15.4 holds Level 3 requirements only.

## V16 Security Logging and Error Handling

### V16.1 Security Logging Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16.1.1 | 2 | An inventory of the logging at each layer | Partial | Every event is listed with its level, fields, source and meaning (`docs/reference/log-events.md:33-72`), with the line format (`:10-31`) and the destinations (`:127-136`); all 36 match the code. Who may read the logs is not stated, and how long they are kept is not decided (`docs/explanation/data-classification.md:37`, `:62-63`; #194) | ADR-0024, ADR-0027, ADR-0063 | `src/__tests__/log-events-doc.test.ts` (event names and levels) | S-52 |

### V16.2 General Logging

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16.2.1 | 2 | Each entry carries when, where, who and what | Met | Every line has a level, an event name and a UTC time (`src/lib/logger.ts:199-204`); proxy lines add the path and method. Lines carry a keyed actor where the token is checked, and a request id shared with the backend (`src/lib/log-context.ts:115-126`, `src/app/api/proxy/[...path]/route.ts:194-195`). A line with no actor is joined to its user through the backend's line with the same id. Without `LOG_ACTOR_KEY` there is no actor, and startup says so (`src/lib/log-context.ts:159-163`) | ADR-0063, ADR-0064 | `src/lib/__tests__/log-context.test.ts`, `src/__tests__/route-handlers-log-context.test.ts` | — |
| 16.2.2 | 2 | Synchronised time sources, timestamps in UTC | Met | `new Date().toISOString()` (`src/lib/logger.ts:202`); the clock is the host's | — | `src/lib/__tests__/logger.test.ts` | — |
| 16.2.3 | 2 | Logs go only to documented destinations | Met | stdout (`src/lib/logger.ts:135-148`) and, when configured, Sentry for `error` lines (`src/lib/monitoring/server.ts:22-55`), as documented (`docs/reference/log-events.md:127-136`) | ADR-0024 | lint: `no-restricted-imports` for `@sentry/*` (`eslint.config.mjs:454-460`) | — |
| 16.2.4 | 2 | Logs in a common, machine-readable format | Met | One JSON object per line (`src/lib/logger.ts:135-142`). What Next itself prints is plain text, beside the logger's own line | ADR-0027 | `src/lib/__tests__/logger.test.ts` | — |
| 16.2.5 | 2 | Sensitive data logged per its protection level | Met | Fields are redacted by key (`src/lib/logger.ts:52-53`, `:71-104`) and strings scrubbed by pattern (`src/lib/scrub-text.ts:42-47`), a net the policy calls no guarantee (`SECURITY.md:82-85`). No call logs a body, a cookie, a header other than the user agent, a token or an email address; the user is a keyed hash (`src/lib/log-context.ts:50-57`) | ADR-0027, ADR-0029, ADR-0063 | `src/lib/__tests__/logger.test.ts`, `src/lib/monitoring/__tests__/scrub.test.ts` | — |

### V16.3 Security Events

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16.3.1 | 2 | Every authentication operation logged, success and failure | Partial | Details withheld (`SECURITY.md`) | ADR-0063 | nothing enforces it | S-44 |
| 16.3.2 | 2 | Failed authorisation attempts logged | Met | A request with no session (`src/app/api/proxy/[...path]/route.ts:174-177`), one from another origin (`:158-161`) and a session the backend refused (`:464`, `:468`) are logged; a 403 for a role is the backend's to log | ADR-0056 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 16.3.3 | 2 | Documented security events, and attempts to bypass controls, logged | Met | A refused path (`src/app/api/proxy/[...path]/route.ts:149`), a cross-origin change (`:159`), a body over the cap (`:215`), a cross-origin sign-out (`src/app/api/auth/logout/route.ts:53`), a CSP violation (`src/app/api/security/csp-report/route.ts:76`), a suppressed telemetry burst (`src/lib/telemetry-intake.ts:52`); each is in `docs/reference/log-events.md:33-72` | ADR-0026, ADR-0055, ADR-0056 | `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/app/api/security/csp-report/__tests__/route.test.ts` | — |
| 16.3.4 | 2 | Unexpected errors and control failures logged | Met | At `error`: an unreachable backend (`src/app/api/proxy/[...path]/route.ts:283`), an unusable issued token (`:366`), a refused backend URL (`:132`), a redirected or malformed refresh (`src/lib/auth-refresh.ts:171`, `:195`), a request error (`src/lib/monitoring/server.ts:90`) | ADR-0024, ADR-0068 | `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/__tests__/instrumentation.test.ts` | — |

### V16.4 Log Protection

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16.4.1 | 2 | Logged data encoded against log injection | Met | Each entry is serialised as one JSON line, so a newline in a field cannot start a new entry (`src/lib/logger.ts:136-142`); a call cannot set the actor (`:198-203`) | ADR-0027, ADR-0063 | `src/lib/__tests__/logger.test.ts` (JSON output), `src/lib/__tests__/log-context.test.ts` (actor); no test sends a newline | — |
| 16.4.2 | 2 | Logs protected from unauthorised access and change | N/A | Log storage is the VPS's (#194); no file found | ADR-0047 | nothing enforces it (N/A) | — |
| 16.4.3 | 2 | Logs sent to a logically separate system | Partial | `error` lines go to Sentry when it is configured (`src/lib/monitoring/server.ts:55`); `info` and `warn` stay on stdout until the deploy ships them (`docs/reference/log-events.md:134-136`; #194) | ADR-0024 | nothing enforces it | S-24 |

### V16.5 Error Handling

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16.5.1 | 2 | A generic message for unexpected or security-sensitive errors | Met | Error bodies are rebuilt from an allowlist (`src/lib/proxy-error-body.ts:60-80`); the proxy's own errors are fixed sentences (`src/app/api/proxy/[...path]/route.ts:89-114`); route errors show fixed copy and a digest (`src/components/ui/RouteErrorPanel.tsx:42-53`) | ADR-0034 | `src/lib/__tests__/proxy-error-body.test.ts`, `src/components/ui/__tests__/RouteErrorPanel.test.tsx` | — |
| 16.5.2 | 2 | Secure operation when an external resource fails | Partial | Details withheld (`SECURITY.md`) | ADR-0054 | nothing enforces it | S-40, S-45 |
| 16.5.3 | 2 | Fails securely, never open | Met | A success without a usable token clears the session (`src/app/api/proxy/[...path]/route.ts:361-370`); a missing or plain-http public API base is refused with a 500 and nothing is forwarded (`:128-134`, `src/lib/env.ts:168-210`); a path that cannot be built safely is refused (`src/lib/auth-paths.ts:169-190`) | ADR-0025, ADR-0068 | `src/app/api/proxy/[...path]/__tests__/route.test.ts`, `src/lib/__tests__/env.test.ts` | — |

## V17 WebRTC

No WebRTC in `src/`: no `RTCPeerConnection` or `getUserMedia`. Every row is N/A for that reason.

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 17.1.1 | 2 | TURN Server | N/A | No WebRTC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 17.2.1 | 2 | Media | N/A | No WebRTC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 17.2.2 | 2 | Media | N/A | No WebRTC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 17.2.3 | 2 | Media | N/A | No WebRTC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 17.2.4 | 2 | Media | N/A | No WebRTC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 17.3.1 | 2 | Signaling | N/A | No WebRTC in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 17.3.2 | 2 | Signaling | N/A | No WebRTC in `src/`; no file found | — | nothing enforces it (N/A) | — |

## Appendix A — NIST CSF 2.0

Governance and repository-level outcomes the ASVS does not reach. One row per subcategory in scope,
on the same scale. A category-level row (no number) stands where this run grades the category as a
whole. Repository settings were read through the GitHub API on 2027-01-02.

| ID | Outcome | Grade | Evidence | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- |
| GV.PO-01 | A policy for managing cybersecurity risk is established and communicated | Met | `SECURITY.md:1-66` for reporters and the advisory time limits; `.claude/rules/security.md:11` for contributors, with the decisions behind it in `docs/explanation/decisions/README.md` | nothing enforces it | — |
| GV.SC | Supply-chain risk is managed | Partial | Actions are pinned by SHA and the base image by digest, both updated weekly (`.github/dependabot.yml:11-26`, `Dockerfile:8`); Dependabot security updates are on; production and image advisories block pull requests (`.github/workflows/test.yml:320-321`, `:374-379`). An install script of a package not yet listed in `allowScripts` still runs (`docs/explanation/decisions/adr-0019-dependency-install-scripts-are-opt-in.md:19-22`), and routine npm updates have no interval (ADR-0072) | CI: `security`, `image`, `dependency-audit` | S-52, S-53 |
| ID.RA-01 | Vulnerabilities in assets are identified, validated and recorded | Met | `npm audit` on every pull request and nightly (`.github/workflows/test.yml:320-321`, `.github/workflows/dependency-audit.yml:11-12`, `:40-41`); Trivy on the image (`.github/workflows/test.yml:374-379`); CodeQL default setup is configured for TypeScript, JavaScript and workflows, weekly; the last audit run is five weeks old (`docs/internal/audits/README.md:9`) | CI: `security`, `image`, `dependency-audit` | — |
| ID.RA-08 | Processes for receiving and responding to vulnerability disclosures exist | Met | Private vulnerability reporting is on; the scope and the acknowledgement target are stated (`SECURITY.md:3-43`), and `public/.well-known/security.txt:1-4` points to them | `src/__tests__/security-txt.test.ts` (the file, not the setting) | — |
| ID.IM-02 | Improvements are identified from security tests and assessments | Met | Every finding becomes an issue (`docs/explanation/decisions/adr-0044-every-task-starts-from-an-issue.md:1`); the 2026-11-28 tracker records each finding's status (`docs/internal/audits/security/audit-2026-11-28/remediation-tracker.md:25`) | nothing enforces it | — |
| PR.AA | Identities, credentials and access are managed | N/A | Owned by lakira-backend; the frontend's part is graded under ASVS V6 to V8 above | nothing enforces it (N/A) | — |
| PR.DS-02 | Data in transit is protected | Partial | HSTS is sent on every route (`next.config.ts:53-54`), and production refuses a backend URL with plain `http` to a host that is not private (`src/lib/env.ts:168-184`). TLS for the deployed app is the reverse proxy's and is not provisioned yet (#194) | `src/lib/__tests__/env.test.ts` (the backend hop) | S-35 |
| PR.PS-01 | Configuration management practices are established and applied | Met | The app's configuration is code and reviewed (`next.config.ts:70-88`, `Dockerfile:8-74`). The live `dev` and `main` rulesets equal `.github/rulesets/dev.json` and `.github/rulesets/main.json`, with no bypass actor. Secret scanning, push protection and Dependabot security updates are on; validity checks are not available to this account (`docs/reference/ci-pipeline/workflows.md:243-262`) | nothing enforces it | — |
| PR.PS-02 | Software is maintained, replaced and removed commensurate with risk | Partial | Vulnerable packages have time limits (`SECURITY.md:45-66`), and the base image is pinned by digest with weekly updates (`Dockerfile:8`, `.github/dependabot.yml:22-26`). Routine npm updates have no interval, as in 15.1.1 | CI: `security`, `image` | S-52 |
| PR.PS-04 | Log records are generated and made available for continuous monitoring | Partial | Graded under ASVS V16: structured, scrubbed lines with an actor and a request id (`src/lib/logger.ts:187-205`); `error` lines go to Sentry when configured; other levels stay on the host (#194) | `src/lib/__tests__/logger.test.ts`, `src/__tests__/log-events-doc.test.ts` | S-24 |
| PR.PS-06 | Secure software development practices are integrated | Met | Every gate runs on every pull request behind one required check (`.github/workflows/test.yml:421-433`, `.github/rulesets/dev.json`); lint bans raw HTML and evaluated strings (`eslint.config.mjs:213`, `:309-312`). CodeQL runs but blocks no merge | CI: `ci`; `src/__tests__/eslint-eval.test.ts` | — |
| DE.CM-09 | Software and runtime environments are monitored for adverse events | Partial | `gitleaks` over full history on every push (`.github/workflows/test.yml:413-414`), GitHub secret scanning, and Trivy on the image (`:374-379`); CSP violations are logged (`src/app/api/security/csp-report/route.ts:76`). Runtime monitoring is Sentry, only when configured, and nothing watches the other levels yet (#194) | CI: `secret-scan`, `image` | S-24 |

## Appendix B — SLSA v1.0 build track

The production image is built in CI on every pull request and push (`.github/workflows/test.yml:332-379`)
but not published: deployment waits on #194. The levels are graded for the image that job
builds.

| ID | Requirement | Grade | Evidence | Enforced by | Finding |
| --- | --- | --- | --- | --- | --- |
| Build L1 | Provenance describing how the artefact was built exists | Not met | No provenance or attestation step in any workflow (`.github/workflows/test.yml:329-331`); left to the deploy pipeline by decision (ADR-0061, #194) | nothing enforces it | S-08 |
| Build L2 | A hosted build platform generates and signs the provenance | Not met | The build runs on GitHub-hosted runners (`.github/workflows/test.yml:334`), but nothing is generated or signed (ADR-0061, #194) | nothing enforces it | S-08 |
| Build L3 | The build platform is hardened against tampering between runs | N/A | Graded once L2 holds; no file found | nothing enforces it (N/A) | — |
| Pins | Every build dependency is pinned | Partial | Actions by commit SHA (`.github/workflows/test.yml:345`, and every other remote `uses:`), npm by lockfile (`package-lock.json:1`), the base image by digest (`Dockerfile:8`), Trivy by digest (`.github/workflows/test.yml:342`) and gitleaks by SHA-256 (`:395`). Alpine packages, `dumb-init` included, are taken at their current version at build time, by decision (`Dockerfile:49-53`) | nothing enforces it, except `src/__tests__/release-versioning.test.ts` for `release.yml` | S-53 |
| Token scope | The build's credentials are least-privilege | Met | Every workflow sets `contents: read` (`.github/workflows/test.yml:16-17`, `.github/workflows/dependency-audit.yml:20-21`, `.github/workflows/stack-e2e.yml:30-31`, `.github/workflows/performance.yml:26-27`, `.github/workflows/release.yml:21-22`); only the release job writes, and only contents (`.github/workflows/release.yml:29-30`). The repository default is also `read` | `src/__tests__/release-versioning.test.ts` for `release.yml`; nothing enforces the rest | — |
| Checkout | Credentials do not persist into later steps | Met | All 15 checkouts set `persist-credentials: false`, the image job's included (`.github/workflows/test.yml:344-347`) | nothing enforces it | — |
| Install scripts | Dependency install scripts cannot run unbidden | Partial | Of the four locked packages that have one, only `cypress` may run it (`package.json:136-141`). A package not on the list still runs its script, and npm prints a notice only (`docs/explanation/decisions/adr-0019-dependency-install-scripts-are-opt-in.md:19-22`, `:49-51`) | nothing enforces it | S-53 |

## Summary

Counted by script from the rows above. Every Level 1 and Level 2 requirement is present, once.

| Chapter | Met | Partial | Not met | N/A | Rows |
| --- | --- | --- | --- | --- | --- |
| V1 Encoding and Sanitization | 9 | 0 | 0 | 18 | 27 |
| V2 Validation and Business Logic | 2 | 2 | 0 | 7 | 11 |
| V3 Web Frontend Security | 14 | 3 | 0 | 2 | 19 |
| V4 API and Web Service | 1 | 1 | 0 | 8 | 10 |
| V5 File Handling | 0 | 0 | 0 | 9 | 9 |
| V6 Authentication | 14 | 1 | 0 | 20 | 35 |
| V7 Session Management | 10 | 2 | 0 | 6 | 18 |
| V8 Authorization | 3 | 0 | 0 | 4 | 7 |
| V9 Self-contained Tokens | 2 | 0 | 0 | 5 | 7 |
| V10 OAuth and OIDC | 0 | 0 | 0 | 29 | 29 |
| V11 Cryptography | 5 | 2 | 0 | 7 | 14 |
| V12 Secure Communication | 1 | 3 | 0 | 5 | 9 |
| V13 Configuration | 10 | 1 | 0 | 2 | 13 |
| V14 Data Protection | 3 | 5 | 1 | 0 | 9 |
| V15 Secure Coding and Architecture | 6 | 4 | 0 | 3 | 13 |
| V16 Security Logging and Error Handling | 11 | 4 | 0 | 1 | 16 |
| V17 WebRTC | 0 | 0 | 0 | 7 | 7 |
| **Total** | **91** | **28** | **1** | **133** | **253** |

Of the 120 requirements this codebase answers for (253 less the 133 N/A), 91 are met
(76%), 28 partly met and 1 not met. On 2026-11-28 it was 71 of 107 (66%), 26 and 10.

| Appendix | Met | Partial | Not met | N/A | Rows |
| --- | --- | --- | --- | --- | --- |
| Appendix A — NIST CSF 2.0 | 6 | 5 | 0 | 1 | 12 |
| Appendix B — SLSA v1.0 build track | 2 | 2 | 2 | 1 | 7 |

## Compared with 2026-11-28

- **Better:** 1.3.2 (Partial to Met), 3.3.1 (Partial to Met), 3.3.3 (Not met to Partial), 3.4.2 (Partial to Met), 3.5.1 (Not met to Met), 3.5.2 (Partial to Met), 4.1.3 (Partial to Met), 6.2.1 (Not met to Met), 6.2.2 (Not met to Met), 7.1.1 (Partial to Met), 7.3.1 (Not met to Met), 7.5.2 (Not met to Met), 11.5.1 (Not met to Met), 14.2.1 (Not met to Partial), 14.3.2 (Partial to Met), 15.1.2 (Not met to Met), 15.2.1 (Partial to Met), 15.2.2 (Not met to Partial), 15.2.3 (Partial to Met), 16.2.1 (Partial to Met).
- **Worse:** 2.4.1 (Met to Partial), 3.4.3 (Met to Partial), 6.2.9 (Met to Partial), 7.2.4 (Met to Partial), 7.4.1 (Met to Partial), 14.2.2 (Met to Not met), 16.5.2 (Met to Partial). None of these is a regression in the code. The earlier run graded them too
  generously: this one read the requirement's exact text, or looked further.
- **Now in scope:** 6.2.3 (N/A to Met), 6.3.1 (N/A to Met), 6.4.3 (N/A to Met), 7.3.2 (N/A to Met), 7.4.3 (N/A to Met), 7.5.1 (N/A to Met), 8.1.1 (N/A to Met), 11.1.1 (N/A to Partial), 11.1.2 (N/A to Partial), 11.2.2 (N/A to Met), 11.2.3 (N/A to Met), 11.4.1 (N/A to Met), 13.3.1 (N/A to Partial). The frontend has gained a part of each, such as the session
  list, the password form and a key of its own, and only that part is graded.
