# Security audit 2026-11-28 — Control matrix

- **Audited commit:** `2c09771c1dd8ab565e41c23f8022539146f89e8d`. Every `file:line` is at that
  commit. `dev` has since moved to `51e81c6` (#243), which changes only the OpenAPI snapshot, one
  description in `src/types/api/generated/lakira-backend.d.ts`, and one line of `CLAUDE.md`; no row
  cites them by line.
- **Basis:** OWASP ASVS 5.0.0 (`OWASP/ASVS` at `v5.0.0_release`, `5cf9b03`), every Level 1 and
  Level 2 requirement, 253 in all ([D-01](../decisions.md)).
- **Grades:** Met, Partial, Not met, N/A, as the [plan](security-audit-plan.md#grades) sets them.
- **Probes:** phase 4 regraded the rows below it names, on 2026-12-02; each cites its `P-NN` in
  the [probe log](probe-log.md).
- **Findings:** phase 5 regraded 3.5.1 and 14.2.1 to Not met on 2026-12-03. Every Not met
  row names its `S-NN` in the grade; the [findings log](findings-log.md) maps every other row
  through its threat.
- **Columns:**
  - **Requirement** is a short paraphrase; the pinned chapter file has the exact text.
  - **Evidence** is `path:line`, or "no file found". An N/A row gives its reason first.
  - **Enforced by** names the test, lint rule or CI job that fails if the control regresses, or
    says "nothing enforces it".
  - **Threat** is the `T-NN` of the [threat model](threat-model.md#carried-to-the-control-matrix).

## V1 Encoding and Sanitization

### V1.1 Encoding and Sanitization Architecture

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.1.1 | 2 | Decode input to canonical form once, before processing | Met | Next decodes route segments once; the proxy treats each as one opaque component and re-encodes it (`src/lib/auth-paths.ts:127-147`) | — | `src/lib/__tests__/auth-paths.test.ts` | — |
| 1.1.2 | 2 | Encode output as the last step, or let the interpreter do it | Met | React escapes text at render; the one hand-built HTML escapes at the point of use (`src/app/api/auth/revive/route.ts:39-56`) | ADR-0028 | `src/app/api/auth/revive/__tests__/route.test.ts` | — |

### V1.2 Injection Prevention

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.2.1 | 1 | Context-appropriate output encoding for HTML, attributes, CSS, headers | Met | JSX escaping throughout; raw HTML is banned (`eslint.config.mjs:187`); the revive page escapes `&<>"` (`src/app/api/auth/revive/route.ts:39-44`) | ADR-0028 | lint: `react/no-danger` | — |
| 1.2.2 | 1 | URLs built from untrusted data are encoded; only safe protocols | Met | Query values are `encodeURIComponent`ed (`src/lib/routes.ts:48`); proxy path segments likewise (`src/lib/auth-paths.ts:138`); links are built only from route helpers (`src/lib/routes.ts:77-103`) | — | `src/lib/__tests__/routes.test.ts` | — |
| 1.2.3 | 1 | Encoding when building JavaScript or JSON | Met | JSON is produced by `JSON.stringify` and `NextResponse.json` (`src/lib/auth-refresh.ts:340`, `src/app/api/proxy/[...path]/route.ts:122`); the only inline script is `next-themes`', carrying the nonce (`src/app/layout.tsx:33`) | ADR-0026 | `src/lib/__tests__/csp.test.ts` | — |
| 1.2.4 | 1 | Parameterised database queries | N/A | No database in this app; owned by lakira-backend. No file found | — | nothing enforces it (N/A) | — |
| 1.2.5 | 1 | No OS command injection | N/A | `src/` runs no OS command; no file found | — | nothing enforces it (N/A) | — |
| 1.2.6 | 2 | No LDAP injection | N/A | No LDAP; no file found | — | nothing enforces it (N/A) | — |
| 1.2.7 | 2 | No XPath injection | N/A | No XPath; no file found | — | nothing enforces it (N/A) | — |
| 1.2.8 | 2 | LaTeX processors configured securely | N/A | No LaTeX; no file found | — | nothing enforces it (N/A) | — |
| 1.2.9 | 2 | Regular-expression metacharacters escaped | N/A | No `RegExp` is built from input anywhere in `src/`; no file found | — | nothing enforces it (N/A) | — |

### V1.3 Sanitization

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.3.1 | 1 | WYSIWYG HTML input sanitised by a known library | N/A | No rich-text input; raw HTML rendering is banned (`eslint.config.mjs:187`) | ADR-0028 | nothing enforces it (N/A) | — |
| 1.3.2 | 1 | No `eval()` or other dynamic code execution | Partial | No `eval` or `new Function` in `src/`; production CSP has no `'unsafe-eval'` (`src/lib/csp.ts:47-48`); zod runs jitless (`src/instrumentation-client.ts:17`). But no lint rule forbids it: `no-eval`, `no-implied-eval` and `no-new-func` are unset, and `eslint-plugin-security` is loaded with no rule on (`eslint.config.mjs:120`, `:275`) | ADR-0026, ADR-0043 | e2e (csp): `cypress/e2e/csp/public-pages.cy.ts` | T-16 |
| 1.3.3 | 2 | Data sanitised before a dangerous context | Met | Log output is redacted and scrubbed, strings cut at 4,096 (`src/lib/logger.ts:63-66`, `:84-101`); error text shown to users goes through `sanitizeErrorMessage` (`src/lib/sanitizeErrorMessage.ts:1`) | ADR-0027 | `src/lib/__tests__/logger.test.ts` | — |
| 1.3.4 | 2 | User-supplied SVG sanitised | N/A | No user-supplied SVG; no file found | — | nothing enforces it (N/A) | — |
| 1.3.5 | 2 | User-supplied Markdown, CSS or templates sanitised or disabled | N/A | No user-supplied markup is rendered; no file found | — | nothing enforces it (N/A) | — |
| 1.3.6 | 2 | SSRF: untrusted destinations validated against an allowlist | Met | The proxy's destination is the configured API base only; segments are opaque and the result checked under the base (`src/lib/auth-paths.ts:127-147`, `src/app/api/proxy/[...path]/route.ts:100-107`) | — | `src/lib/__tests__/auth-paths.test.ts` | — |
| 1.3.7 | 2 | No template built from untrusted input | N/A | No server-side templating; no file found | — | nothing enforces it (N/A) | — |
| 1.3.8 | 2 | JNDI input sanitised | N/A | No JNDI; no file found | — | nothing enforces it (N/A) | — |
| 1.3.9 | 2 | memcache input sanitised | N/A | No memcache; no file found | — | nothing enforces it (N/A) | — |
| 1.3.10 | 2 | Format strings sanitised | N/A | The logger takes structured fields, not format strings (`src/lib/logger.ts:160`) | ADR-0027 | nothing enforces it (N/A) | — |
| 1.3.11 | 2 | SMTP or IMAP input sanitised | N/A | No mail is sent from this app; owned by lakira-backend. No file found | — | nothing enforces it (N/A) | — |

### V1.4 Memory, String, and Unmanaged Code

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.4.1 | 2 | Memory-safe strings and copies | N/A | Managed runtime (Node, the browser); no unmanaged code in `src/`. No file found | — | nothing enforces it (N/A) | — |
| 1.4.2 | 2 | Integer overflow prevented | N/A | No arithmetic on untrusted sizes or offsets in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 1.4.3 | 2 | Freed memory released, no dangling pointers | N/A | Garbage-collected runtime; no file found | — | nothing enforces it (N/A) | — |

### V1.5 Safe Deserialization

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1.5.1 | 1 | XML parsers restrictive, no external entities | N/A | No XML parsing in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 1.5.2 | 2 | Deserialisation of untrusted data is safe | Met | Untrusted bodies are parsed with `JSON.parse` only, after a byte cap (`src/lib/telemetry-intake.ts:60-63`, `src/lib/auth-refresh.ts:328`) | — | `src/lib/__tests__/telemetry-intake.test.ts` | — |

## V2 Validation and Business Logic

### V2.1 Validation and Business Logic Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.1.1 | 1 | Documentation defines input validation rules | Met | `.claude/rules/forms-and-validation.md:12-21` defines where rules live and that the server is authoritative; the atoms are in `src/constants/zod-rules.ts:39-46` | ADR-0043 | `src/constants/__tests__/zod-rules.test.ts` | — |
| 2.1.2 | 2 | Documentation defines consistency rules for combined items | N/A | Business consistency is owned by lakira-backend; the client mirrors only password confirmation. No file found | — | nothing enforces it (N/A) | — |
| 2.1.3 | 2 | Business-logic limits documented, per user and global | N/A | Owned by lakira-backend; the frontend records them in `.claude/rules/data-access.md:80` | — | nothing enforces it (N/A) | — |

### V2.2 Input Validation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.2.1 | 1 | Input validated against business expectations, positively | Partial | Forms validate with zod (`src/constants/zod-rules.ts:39-46`). The username rule checks only a minimum length (`src/constants/zod-rules.ts:39`), while the backend now refuses over 50 characters and characters outside a pattern (#236), so the form passes values the backend rejects | ADR-0043 | `src/constants/__tests__/zod-rules.test.ts` | T-22 |
| 2.2.2 | 1 | Validation enforced at a trusted service layer, not the client | Met | The proxy forwards to the backend, which validates every request; client validation is documented as a convenience (`.claude/rules/forms-and-validation.md:21`) | — | nothing enforces it | — |
| 2.2.3 | 2 | Combinations of related items are reasonable | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |

### V2.3 Business Logic Security

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.3.1 | 1 | Business flows run in order, without skipped steps | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 2.3.2 | 2 | Business-logic limits implemented as documented | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 2.3.3 | 2 | Business operations are transactional | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 2.3.4 | 2 | Locking prevents double-booking of limited resources | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |

### V2.4 Anti-automation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.4.1 | 2 | Anti-automation against excessive calls | Met | The backend rate-limits (`.claude/rules/data-access.md:80`); the proxy forwards the client's address so the limits apply per client (`src/lib/client-address.ts:21-31`, `src/app/api/proxy/[...path]/route.ts:134-135`); the client retries only safe or idempotent requests (`src/services/api/api.ts:33-54`) | ADR-0049, ADR-0050 | `src/lib/__tests__/client-address.test.ts` | — |

## V3 Web Frontend Security

V3.1 and V3.6 hold Level 3 requirements only.

### V3.2 Unintended Content Interpretation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3.2.1 | 1 | Responses cannot be rendered in the wrong context | Met | `nosniff` on every response (`next.config.ts:57-58`, `:79-80`); a static CSP on `/api` and `/_next` (`next.config.ts:82-83`); JSON responses from `NextResponse.json`. `nosniff` confirmed on every route kind P-01 requested; the one exception, the server's bare 500 to `TRACE`, a method no browser can send, carries none (P-08) | ADR-0026 | `src/lib/__tests__/csp.test.ts` | T-18 |
| 3.2.2 | 1 | Text rendered with safe functions, not as HTML | Met | React renders text nodes; `dangerouslySetInnerHTML` fails lint (`eslint.config.mjs:187`); no `innerHTML` in `src/` | ADR-0028 | lint: `react/no-danger` | — |

### V3.3 Cookie Setup

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3.3.1 | 1 | Cookies are `Secure`, with a `__Host-` or `__Secure-` prefix | Partial | Both cookies are `Secure` (`src/constants/app.ts:44`, `src/lib/auth-refresh.ts:277`); neither name carries a prefix (`src/constants/app.ts:28`, `:70`) | — | `src/lib/__tests__/auth-refresh.test.ts` | T-17 |
| 3.3.2 | 2 | `SameSite` set per the cookie's purpose | Met | `Lax` on the access cookie, for top-level navigation; `Strict` on the refresh cookie, used only by same-site `/api` calls (`src/constants/app.ts:43`, `src/lib/auth-refresh.ts:276`; `.claude/rules/security.md:19-22`) | — | `src/lib/__tests__/auth-refresh.test.ts` | T-04, T-07 |
| 3.3.3 | 2 | `__Host-` prefix unless shared with other hosts | Not met (S-14) | No prefix on either cookie (`src/constants/app.ts:28`, `:70`). `lakira_token` (`Path=/`, host-only, `Secure`) could take `__Host-`; `lakira_refresh` (`Path=/api`) could take `__Secure-` | — | nothing enforces it | T-17 |
| 3.3.4 | 2 | Session cookies are `HttpOnly`, sent only by `Set-Cookie` | Met | `httpOnly` on both (`src/constants/app.ts:42`, `src/lib/auth-refresh.ts:275`); the proxy strips the token from response bodies (`src/app/api/proxy/[...path]/route.ts:246-264`) | ADR-0025 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |

### V3.4 Browser Security Mechanism Headers

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3.4.1 | 1 | HSTS on every response, at least a year, subdomains at L2 | Met | `max-age=63072000; includeSubDomains; preload` on `/(.*)` (`next.config.ts:52-55`, `:79-80`); confirmed on every route kind P-01 requested; the one exception, the server's bare 500 to `TRACE`, a method no browser can send, carries none (P-08) | — | nothing enforces it | — |
| 3.4.2 | 1 | `Access-Control-Allow-Origin` fixed, or validated against an allowlist | Partial | The app sets no CORS header of its own. Probed by P-04; the result is withheld (`SECURITY.md`) and carried by a private draft | — | nothing enforces it | T-05 |
| 3.4.3 | 2 | A CSP that limits script, with `object-src 'none'` and `base-uri` | Met | Per-request nonce, `'strict-dynamic'`, `object-src 'none'`, `base-uri 'self'` (`src/lib/csp.ts:44-71`); a static policy elsewhere (`next.config.ts:26-41`). `style-src` allows `'unsafe-inline'` (`src/lib/csp.ts:61`), by decision | ADR-0026, ADR-0030 | `src/lib/__tests__/csp.test.ts`, e2e (csp) | T-01 |
| 3.4.4 | 2 | `X-Content-Type-Options: nosniff` on every response | Met | `next.config.ts:57-58`, applied to `/(.*)` (`:79-80`) | — | nothing enforces it | — |
| 3.4.5 | 2 | A referrer policy that does not leak to third parties | Met | `Referrer-Policy: strict-origin-when-cross-origin` (`next.config.ts:45-46`) | — | nothing enforces it | — |
| 3.4.6 | 2 | `frame-ancestors` on every response | Met | `frame-ancestors 'self'` in both policies (`src/lib/csp.ts:66`, `next.config.ts:36`); `X-Frame-Options: SAMEORIGIN` too (`next.config.ts:65-66`) | ADR-0026 | `src/lib/__tests__/csp.test.ts` | — |

### V3.5 Browser Origin Separation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3.5.1 | 1 | Without preflight reliance, sensitive requests are checked to come from the app | Not met (S-02) | Probed by P-05; the result is withheld (`SECURITY.md`) and carried by a private draft. The cookie's `SameSite` is graded at 3.3.2 | — | nothing enforces it | T-04, T-07 |
| 3.5.2 | 1 | With preflight reliance, no sensitive call works without a preflight | Partial | The client sends `application/json` (`src/services/api/api.ts:24-30`); what the proxy accepts (`src/app/api/proxy/[...path]/route.ts:125-141`) was probed by P-05, and the result is withheld (`SECURITY.md`) | — | nothing enforces it | T-04 |
| 3.5.3 | 1 | Sensitive functionality uses unsafe methods, not `GET` | Partial | State changes go through `POST`, `PUT`, `PATCH` and `DELETE`, except revival, a `GET` because a redirected navigation is one; it rotates the refresh token (`src/app/api/auth/revive/route.ts:84-114`); P-03 saw each revival rotate it | — | nothing enforces it | T-07 |
| 3.5.4 | 2 | Separate applications on separate hostnames | N/A | Deployment is not provisioned (#194); the design puts the backend on its own host (ADR-0047). No file found | ADR-0047 | nothing enforces it (N/A) | — |
| 3.5.5 | 2 | `postMessage` messages from untrusted origins discarded | N/A | No `postMessage` listener in `src/`; no file found | — | nothing enforces it (N/A) | — |

### V3.7 Other Browser Security Considerations

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3.7.1 | 2 | Only supported client-side technologies | Met | React 19 and Next 16 only; no plugins (`package.json:51-78`) | — | CI: `dependency-audit` | — |
| 3.7.2 | 2 | Automatic redirects to other hosts only to an allowlist | Met | Return paths that resolve to another origin are refused (`src/lib/routes.ts:63-73`); no redirect names another host | — | `src/lib/__tests__/routes.test.ts` | — |

## V4 API and Web Service

### V4.1 Generic Web Service Security

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4.1.1 | 1 | Every body has a matching `Content-Type` with a charset | Partial | Route handlers answer with `NextResponse.json` and the revive page sets `text/html; charset=utf-8` (`src/app/api/auth/revive/route.ts:77`); JSON relayed from the backend carries `charset=utf-8`, while the proxy's and the auth routes' own JSON answers are `application/json` with no charset: the 401, the `Invalid path` 400 and sign-out's 200 (P-01, P-07) | — | nothing enforces it | T-18 |
| 4.1.2 | 2 | Only user-facing endpoints redirect HTTP to HTTPS | N/A | TLS and any redirect live in the reverse proxy, not provisioned (#194); no file found | ADR-0047 | nothing enforces it (N/A) | — |
| 4.1.3 | 2 | Headers set by an intermediary cannot be overridden by the user | Partial | The proxy drops the browser's `X-Forwarded-For`, `X-Real-IP` and `Forwarded` and writes its own (`src/app/api/proxy/[...path]/route.ts:40-48`, `:134-135`). `X-Forwarded-Host` and `X-Forwarded-Proto` are passed to the backend as received (`:125-129`) | ADR-0049 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | T-03, T-19 |

### V4.2 HTTP Message Structure Validation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4.2.1 | 2 | Every component frames messages correctly (no request smuggling) | N/A | Framing is done by Node's HTTP parser and the reverse proxy, neither of which is this code; the proxy drops `content-length` and `transfer-encoding` it relays (`src/app/api/proxy/[...path]/route.ts:229-231`) | ADR-0047 | nothing enforces it (N/A) | — |

### V4.3 GraphQL

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4.3.1 | 2 | GraphQL query cost limited | N/A | No GraphQL; no file found | — | nothing enforces it (N/A) | — |
| 4.3.2 | 2 | GraphQL introspection disabled in production | N/A | No GraphQL; no file found | — | nothing enforces it (N/A) | — |

### V4.4 WebSocket

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4.4.1 | 1 | WebSockets over TLS | N/A | No WebSocket in `src/`; no file found | — | nothing enforces it (N/A) | — |
| 4.4.2 | 2 | WebSocket handshake checks `Origin` | N/A | No WebSocket; no file found | — | nothing enforces it (N/A) | — |
| 4.4.3 | 2 | Dedicated WebSocket tokens meet session rules | N/A | No WebSocket; no file found | — | nothing enforces it (N/A) | — |
| 4.4.4 | 2 | WebSocket tokens obtained through the authenticated session | N/A | No WebSocket; no file found | — | nothing enforces it (N/A) | — |

## V5 File Handling

No upload or download path exists in `src/`: no file input, `FormData` or `Content-Disposition`.
Every row is N/A for that reason.

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 5.1.1 | 2 | Documentation defines permitted file types and sizes | N/A | No file handling; no file found | — | nothing enforces it (N/A) | — |
| 5.2.1 | 1 | Only files of a processable size accepted | N/A | No upload; no file found | — | nothing enforces it (N/A) | — |
| 5.2.2 | 1 | File extension and content checked | N/A | No upload; no file found | — | nothing enforces it (N/A) | — |
| 5.2.3 | 2 | Archives checked before decompression | N/A | No upload; no file found | — | nothing enforces it (N/A) | — |
| 5.3.1 | 1 | Uploaded files never executed | N/A | No upload; no file found | — | nothing enforces it (N/A) | — |
| 5.3.2 | 1 | File paths built from trusted data | N/A | No file operation on request data; no file found | — | nothing enforces it (N/A) | — |
| 5.4.1 | 2 | Downloads name their file in `Content-Disposition` | N/A | No download; no file found | — | nothing enforces it (N/A) | — |
| 5.4.2 | 2 | Served file names encoded | N/A | No download; no file found | — | nothing enforces it (N/A) | — |
| 5.4.3 | 2 | Untrusted files scanned before serving | N/A | No download; no file found | — | nothing enforces it (N/A) | — |

## V6 Authentication

The backend owns authentication: passwords, their policy, recovery and any second factor. The
frontend owns the forms, how credentials and tokens travel, and what it documents.

### V6.1 Authentication Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.1.1 | 1 | Documentation defines anti-automation for brute force and stuffing | N/A | Owned by lakira-backend; the frontend records the limits in `.claude/rules/data-access.md:80` | — | nothing enforces it (N/A) | — |
| 6.1.2 | 2 | A list of context-specific words to forbid in passwords | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 6.1.3 | 2 | Every authentication pathway documented with its controls | Met | One pathway, email and password through the proxy (`.claude/rules/data-access.md:36`); the token-issuing operations are listed (`src/lib/auth-paths.ts:88-93`) | ADR-0025 | `src/lib/__tests__/auth-paths.test.ts` | — |

### V6.2 Password Security

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.2.1 | 1 | Passwords at least 8 characters | Not met (S-15) | The contract's minimum is 6 (`docs/reference/api/lakira-backend-openapi.json:1988`, `RegisterRequest.password`), and the client mirrors it (`src/constants/zod-rules.ts:41`). Owned by lakira-backend; the client follows | — | `src/constants/__tests__/zod-rules.test.ts` | T-20 |
| 6.2.2 | 1 | Users can change their password | Not met (S-16) | The backend offers `POST /auth/change-password`, but the frontend has no form that calls it: no file found outside the generated types | — | nothing enforces it | T-21 |
| 6.2.3 | 1 | Changing a password requires the current one | N/A | Owned by lakira-backend (`ChangePasswordRequest.currentPassword` in the contract); no frontend form (T-21). No file found | — | nothing enforces it (N/A) | T-21 |
| 6.2.4 | 1 | New passwords checked against the top 3000 | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 6.2.5 | 1 | No composition rules | Met | The client checks length only (`src/constants/zod-rules.ts:41`) | — | `src/constants/__tests__/zod-rules.test.ts` | — |
| 6.2.6 | 1 | Password fields use `type=password` | Met | `src/features/auth/components/LoginForm.tsx:114`, `src/features/auth/components/RegisterForm.tsx:141`, `:164` | — | `src/features/auth/components/__tests__/auth-form-autocomplete.test.tsx` | — |
| 6.2.7 | 1 | Paste and password managers permitted | Met | No paste handler on any auth field; `autoComplete` is `current-password` and `new-password` (`src/features/auth/components/LoginForm.tsx:109`, `src/features/auth/components/RegisterForm.tsx:142`) | — | `src/features/auth/components/__tests__/auth-form-autocomplete.test.tsx` | — |
| 6.2.8 | 1 | Password verified exactly as received, untruncated | Met | `zPassword` neither trims nor truncates (`src/constants/zod-rules.ts:41`); the proxy forwards the body as sent (`src/app/api/proxy/[...path]/route.ts:159-162`) | — | `src/constants/__tests__/zod-rules.test.ts` | — |
| 6.2.9 | 2 | Passwords of at least 64 characters permitted | Met | No maximum on the client (`src/constants/zod-rules.ts:41`) or in the contract | — | nothing enforces it | — |
| 6.2.10 | 2 | No periodic rotation required | Met | Nothing in the app expires a password; no file found | — | nothing enforces it | — |
| 6.2.11 | 2 | The context-specific word list is applied | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 6.2.12 | 2 | New passwords checked against breached sets | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |

### V6.3 General Authentication Security

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.3.1 | 1 | Brute-force and stuffing defences per the documentation | N/A | Owned by lakira-backend (rate limits, `.claude/rules/data-access.md:80`); the proxy forwards the client's address so they apply per client (`src/lib/client-address.ts:21-31`) | ADR-0049 | nothing enforces it (N/A) | — |
| 6.3.2 | 1 | No default accounts | Met | No account, credential or seed user in the repository; `gitleaks` scans history (`.github/workflows/test.yml:325`) | — | CI: `secret-scan` | — |
| 6.3.3 | 2 | Multi-factor authentication, or a combination of factors | N/A | Owned by lakira-backend, which offers none; no file found | — | nothing enforces it (N/A) | — |
| 6.3.4 | 2 | No undocumented authentication pathway | Met | Every unauthenticated backend path is listed and compared with the contract (`src/lib/auth-paths.ts:66-75`) | ADR-0053 | `src/lib/__tests__/auth-paths.test.ts` | — |

### V6.4 Authentication Factor Lifecycle and Recovery

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.4.1 | 1 | Initial passwords and activation codes random and short-lived | N/A | Owned by lakira-backend (verification and reset tokens); no file found | — | nothing enforces it (N/A) | — |
| 6.4.2 | 1 | No password hints or secret questions | Met | None in any form under `src/features/auth/components/`; no file found | — | nothing enforces it | — |
| 6.4.3 | 2 | Password reset does not bypass any second factor | N/A | Owned by lakira-backend; no second factor exists. No file found | — | nothing enforces it (N/A) | — |
| 6.4.4 | 2 | A lost factor needs identity proofing to replace | N/A | No second factor; no file found | — | nothing enforces it (N/A) | — |

### V6.5 General Multi-factor Authentication Requirements

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.5.1 | 2 | One-time codes usable once | N/A | No multi-factor authentication; no file found | — | nothing enforces it (N/A) | — |
| 6.5.2 | 2 | Low-entropy lookup secrets hashed | N/A | No multi-factor authentication; no file found | — | nothing enforces it (N/A) | — |
| 6.5.3 | 2 | Codes and seeds from a CSPRNG | N/A | No multi-factor authentication; no file found | — | nothing enforces it (N/A) | — |
| 6.5.4 | 2 | Codes of at least 20 bits | N/A | No multi-factor authentication; no file found | — | nothing enforces it (N/A) | — |
| 6.5.5 | 2 | Codes have a defined lifetime | N/A | No multi-factor authentication; no file found | — | nothing enforces it (N/A) | — |

### V6.6 Out-of-Band Authentication Mechanisms

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.6.1 | 2 | SMS or phone OTP only to a validated number | N/A | No out-of-band authentication; no file found | — | nothing enforces it (N/A) | — |
| 6.6.2 | 2 | Out-of-band codes bound to their request | N/A | No out-of-band authentication; no file found | — | nothing enforces it (N/A) | — |
| 6.6.3 | 2 | Out-of-band codes rate-limited | N/A | No out-of-band authentication; no file found | — | nothing enforces it (N/A) | — |

### V6.8 Authentication with an Identity Provider

V6.7 holds Level 3 requirements only.

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6.8.1 | 2 | Identities cannot be spoofed across identity providers | N/A | No identity provider; no file found | — | nothing enforces it (N/A) | — |
| 6.8.2 | 2 | Signatures on assertions always validated | N/A | No assertions from an identity provider. The app's own JWT is verified by the backend, not here (V9). No file found | — | nothing enforces it (N/A) | — |
| 6.8.3 | 2 | SAML assertions used once | N/A | No SAML; no file found | — | nothing enforces it (N/A) | — |
| 6.8.4 | 2 | Required authentication strength verified from the IdP | N/A | No identity provider; no file found | — | nothing enforces it (N/A) | — |

## V7 Session Management

### V7.1 Session Management Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7.1.1 | 2 | Inactivity timeout and absolute lifetime documented, with justification | Partial | The cookie and token lifetimes are documented (`.claude/rules/security.md:19-24`); no inactivity timeout is defined, and the refresh family's absolute lifetime is the backend's | — | nothing enforces it | T-23 |
| 7.1.2 | 2 | Concurrent sessions per account documented | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 7.1.3 | 2 | Federated session systems documented | N/A | No federation; no file found | — | nothing enforces it (N/A) | — |

### V7.2 Fundamental Session Management Security

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7.2.1 | 1 | Session tokens verified by a trusted backend | Met | Every proxied call carries the token to the backend, which verifies it (`src/app/api/proxy/[...path]/route.ts:137-141`); the edge gate reads `exp` only, to pick a page (`src/lib/jwt.ts:72-83`) | ADR-0025 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 7.2.2 | 1 | Dynamically generated tokens, not static secrets | Met | Tokens are issued per sign-in by the backend and stored per browser (`src/app/api/proxy/[...path]/route.ts:247-263`); no API key in `src/` | ADR-0025 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 7.2.3 | 1 | Reference tokens random, 128 bits or more | N/A | The refresh token is generated by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 7.2.4 | 1 | A new token on each authentication, the old one ended | Met | Each sign-in, registration or switch stores the newly issued token (`src/app/api/proxy/[...path]/route.ts:247-263`, `:322-339`); the backend ends the previous one | ADR-0025 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |

### V7.3 Session Timeout

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7.3.1 | 2 | An inactivity timeout enforced | Not met (S-17) | None: a refresh token stays redeemable for its 30 days whatever the activity (`src/constants/app.ts:83`). Owned by lakira-backend | — | nothing enforces it | T-23 |
| 7.3.2 | 2 | An absolute maximum session lifetime enforced | N/A | Owned by lakira-backend, which decides whether rotation extends the family; the cookies cap at 30 days (`src/constants/app.ts:60`, `:83`) | — | nothing enforces it (N/A) | T-23 |

### V7.4 Session Termination

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7.4.1 | 1 | A terminated session cannot be used again | Met | Sign-out tells the backend and clears both cookies whatever it answers (`src/app/api/auth/logout/route.ts:45-67`); a refused refresh clears both too (`src/app/api/auth/revive/route.ts:130-137`) | — | `src/app/api/auth/logout/__tests__/route.test.ts` | — |
| 7.4.2 | 1 | Sessions end when an account is disabled or deleted | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 7.4.3 | 2 | Option to end other sessions after a factor change | N/A | Owned by lakira-backend, which ends every other session on a password change or reset (backend #350). No file found | — | nothing enforces it (N/A) | — |
| 7.4.4 | 2 | Sign-out visible on every authenticated page | Met | In the sidebar (`src/components/layout/Sidebar.tsx:33`) and, below `lg`, on the account page (`src/app/(app)/account/page.tsx:132-137`) | ADR-0033 | nothing enforces it | — |
| 7.4.5 | 2 | Administrators can end a user's or every session | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |

### V7.5 Defenses Against Session Abuse

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7.5.1 | 2 | Re-authentication before changing sensitive account attributes | N/A | Owned by lakira-backend: the current password is asked for both a password and an email change (backend #353, #354). No file found | — | nothing enforces it (N/A) | — |
| 7.5.2 | 2 | Users can view and end their active sessions | Not met (S-18) | No list of sessions in the product, on either side; no file found | — | nothing enforces it | T-24 |

### V7.6 Federated Re-authentication

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 7.6.1 | 2 | Lifetimes between relying parties and the IdP behave as documented | N/A | No federation; no file found | — | nothing enforces it (N/A) | — |
| 7.6.2 | 2 | A session is created only by an explicit user action | Met | Sessions are created only by the sign-in and registration forms through the proxy (`src/app/api/proxy/[...path]/route.ts:247-263`); revival renews an existing one (`src/app/api/auth/revive/route.ts:114-147`) | ADR-0025 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |

## V8 Authorization

The backend owns authorisation. The frontend's part is that it makes no authorisation decision of
its own and denies unauthenticated requests by default.

### V8.1 Authorization Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8.1.1 | 1 | Function and data-level access rules documented | N/A | Owned by lakira-backend; the frontend's part, deny by default, is documented in `.claude/rules/security.md:41-43` | ADR-0053 | nothing enforces it (N/A) | — |
| 8.1.2 | 2 | Field-level access rules documented | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |

### V8.2 General Authorization Design

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8.2.1 | 1 | Function-level access only with explicit permission | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 8.2.2 | 1 | Data-level access only with explicit permission (IDOR, BOLA) | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 8.2.3 | 2 | Field-level access only with explicit permission (BOPLA) | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |

### V8.3 Operation Level Authorization

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8.3.1 | 1 | Authorisation enforced at a trusted layer, not the client | Met | The client hides nothing it relies on for access; every request is decided by the backend, and the proxy refuses unauthenticated ones by default (`src/app/api/proxy/[...path]/route.ts:120-123`) | ADR-0053 | `src/lib/__tests__/auth-paths.test.ts` | — |

### V8.4 Other Authorization Considerations

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 8.4.1 | 2 | Cross-tenant controls in multi-tenant applications | Met | The frontend's half: every query key is scoped by organisation (`src/features/__tests__/key-tenant-scoping.test.ts`), and a switch reloads the document to empty every cache (`src/lib/hard-navigate.ts:11`). The data itself is the backend's | ADR-0015, ADR-0020 | `src/features/__tests__/key-tenant-scoping.test.ts` | — |

## V9 Self-contained Tokens

The backend issues and verifies the JWT. The frontend reads two claims without verifying them,
`exp` at the edge gate (`src/lib/jwt.ts:72-83`) and `organizationId` for a server-side cache key
(`src/services/api/serverHeaders.ts:46-52`), and decides no access from either: the threat
model's TB1 and TB4 rows record why that is accepted.

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 9.1.1 | 1 | Token contents accepted only after the signature is validated | Met | Every request that acts on the token reaches the backend, which validates it (`src/app/api/proxy/[...path]/route.ts:137-141`); the unverified reads choose a page or a cache key only (`src/lib/jwt.ts:72-83`, `src/services/api/serverHeaders.ts:46-52`) | ADR-0025 | `src/lib/__tests__/jwt.test.ts` | — |
| 9.1.2 | 1 | Only allowlisted algorithms create and verify tokens | N/A | Owned by lakira-backend, the only signer and verifier; no file found | — | nothing enforces it (N/A) | — |
| 9.1.3 | 1 | Verification keys come from trusted, pre-configured sources | N/A | Owned by lakira-backend; the frontend holds no key. No file found | — | nothing enforces it (N/A) | — |
| 9.2.1 | 1 | Tokens accepted only within their validity span | Met | The edge gate treats a missing, non-numeric or past `exp` as unusable (`src/lib/jwt.ts:72-79`); the backend enforces it authoritatively | — | `src/lib/__tests__/jwt.test.ts` | — |
| 9.2.2 | 2 | The token's type and purpose checked before use | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 9.2.3 | 2 | Only tokens meant for this service (audience) accepted | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 9.2.4 | 2 | One issuer key across audiences means an audience claim | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |

## V10 OAuth and OIDC

No OAuth or OpenID Connect client, server or flow exists in `src/`. Every row is N/A for that
reason.

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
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

The frontend holds no key and performs no encryption, hashing or signing: tokens are issued and
verified by the backend, and TLS terminates at the reverse proxy (ADR-0047). Its one cryptographic
act is generating the CSP nonce.

### V11.1 Cryptographic Inventory and Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11.1.1 | 2 | A documented key-management policy and lifecycle | N/A | The frontend holds no cryptographic key; owned by lakira-backend and the VPS. No file found | — | nothing enforces it (N/A) | — |
| 11.1.2 | 2 | A maintained cryptographic inventory | N/A | No key, certificate or algorithm is configured in the frontend; no file found | — | nothing enforces it (N/A) | — |

### V11.2 Secure Cryptography Implementation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11.2.1 | 2 | Industry-validated cryptographic implementations | Met | The nonce comes from the platform's Web Crypto (`src/lib/csp.ts:24`); no hand-written cryptography in `src/` | ADR-0026 | `src/lib/__tests__/csp.test.ts` | — |
| 11.2.2 | 2 | Designed for crypto agility | N/A | No algorithm is chosen by the frontend; no file found | — | nothing enforces it (N/A) | — |
| 11.2.3 | 2 | Every primitive gives at least 128 bits of security | N/A | No key or cipher in the frontend; the nonce's entropy is graded under 11.5.1. No file found | — | nothing enforces it (N/A) | — |

### V11.3 Encryption Algorithms

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11.3.1 | 1 | No ECB or weak padding | N/A | The frontend encrypts nothing; no file found | — | nothing enforces it (N/A) | — |
| 11.3.2 | 1 | Only approved ciphers and modes | N/A | The frontend encrypts nothing; no file found | — | nothing enforces it (N/A) | — |
| 11.3.3 | 2 | Encrypted data protected against modification | N/A | The frontend encrypts nothing; no file found | — | nothing enforces it (N/A) | — |

### V11.4 Hashing and Hash-based Functions

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11.4.1 | 1 | Only approved hash functions | N/A | The frontend hashes nothing; no file found | — | nothing enforces it (N/A) | — |
| 11.4.2 | 2 | Passwords stored with an approved password hash | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 11.4.3 | 2 | Collision-resistant hashes for signatures and integrity | N/A | The frontend signs nothing; no file found | — | nothing enforces it (N/A) | — |
| 11.4.4 | 2 | Approved key derivation from passwords | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |

### V11.5 Random Values

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11.5.1 | 2 | Non-guessable values from a CSPRNG, with at least 128 bits (UUIDs do not qualify) | Not met (S-20) | The CSP nonce is `btoa(crypto.randomUUID())` (`src/lib/csp.ts:24`): a CSPRNG, but a version 4 UUID carries 122 random bits, and the requirement names UUIDs as not qualifying | ADR-0026 | nothing enforces it | T-32 |

### V11.6 Public Key Cryptography

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 11.6.1 | 2 | Approved algorithms for key generation and signatures | N/A | No key generation or signature in the frontend; no file found | — | nothing enforces it (N/A) | — |

V11.7 holds Level 3 requirements only.

## V12 Secure Communication

TLS terminates at the reverse proxy on the VPS (`docs/explanation/decisions/adr-0047-the-frontend-runs-on-the-backends-vps.md:24`),
which is not provisioned yet (#194). The rows on TLS configuration are N/A until it is.

### V12.1 General TLS Security Guidance

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 12.1.1 | 1 | Only current TLS versions enabled | N/A | TLS is configured at the reverse proxy, not provisioned (#194); no file found | ADR-0047 | nothing enforces it (N/A) | — |
| 12.1.2 | 2 | Only recommended cipher suites | N/A | As 12.1.1; no file found | ADR-0047 | nothing enforces it (N/A) | — |
| 12.1.3 | 2 | mTLS client certificates validated | N/A | No mTLS; no file found | — | nothing enforces it (N/A) | — |

### V12.2 HTTPS Communication with External Facing Services

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 12.2.1 | 1 | TLS for all client connections, with no fallback | Partial | The app's half holds: HSTS on every response (`next.config.ts:52-55`) and `Secure` cookies (`src/constants/app.ts:44`). The listener itself is plain HTTP behind the reverse proxy (`Dockerfile:40-41`), whose TLS is not provisioned (#194) | ADR-0047, ADR-0048 | nothing enforces it | — |
| 12.2.2 | 1 | Publicly trusted certificates on external services | N/A | Certificates live at the reverse proxy (#194); no file found | ADR-0047 | nothing enforces it (N/A) | — |

### V12.3 General Service to Service Communication Security

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 12.3.1 | 2 | Encrypted transport for every inbound and outbound connection | Partial | Server-side calls to the proxy stay inside the process's host on `127.0.0.1` (`src/lib/env.ts:168`), accepted in ADR-0050. The hop to the backend uses whatever scheme `API_URL` names; nothing requires `https` (`src/lib/env.ts:139-155`) | ADR-0047, ADR-0050 | nothing enforces it | T-26 |
| 12.3.2 | 2 | TLS clients validate server certificates | Met | Outbound calls use Node's `fetch`, which validates certificates by default; nothing in `src/` disables it (no `rejectUnauthorized` or `NODE_TLS_REJECT_UNAUTHORIZED`). No file found | — | nothing enforces it | — |
| 12.3.3 | 2 | TLS between internal HTTP services, with no fallback | Partial | As 12.3.1: the backend hop's scheme is configuration, not a check (`src/lib/env.ts:139-155`) | ADR-0047 | nothing enforces it | T-26 |
| 12.3.4 | 2 | Internal TLS uses trusted certificates | N/A | Internal certificates, if any, belong to the VPS stack (#194); no file found | ADR-0047 | nothing enforces it (N/A) | — |

## V13 Configuration

### V13.1 Configuration Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 13.1.1 | 2 | Every communication need documented, external services included | Met | The environment matrix names every outbound target and variable (`.claude/rules/environment.md:23-46`, `docs/reference/environments.md:22-41`); Sentry is optional (ADR-0024) | ADR-0024, ADR-0050 | `src/lib/__tests__/env.test.ts` | — |

### V13.2 Backend Communication Configuration

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 13.2.1 | 2 | Component-to-component calls outside the user session are authenticated | Met | The frontend has no service account: every backend call carries the user's own token or refresh cookie (`src/app/api/proxy/[...path]/route.ts:137-141`, `src/app/api/auth/logout/route.ts:46-48`) | ADR-0025 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 13.2.2 | 2 | Least-privilege accounts for component communication | Met | The process runs as the unprivileged `node` user (`Dockerfile:51`); it holds no backend credential of its own | ADR-0048 | docker:smoke (`scripts/image-smoke.sh`) | — |
| 13.2.3 | 2 | No default credentials for service authentication | N/A | No service credential exists; no file found | — | nothing enforces it (N/A) | — |
| 13.2.4 | 2 | An allowlist of external systems the app may reach | Met | Outbound calls go only to the configured API base (`src/lib/env.ts:139-155`, `src/lib/auth-paths.ts:127-147`) and, when set, Sentry (`src/lib/monitoring/server.ts:29`) | ADR-0024 | `src/lib/__tests__/auth-paths.test.ts` | — |
| 13.2.5 | 2 | The server's outbound requests limited to an allowlist | Met | As 13.2.4: no request destination comes from user input (`src/lib/auth-paths.ts:127-147`) | — | `src/lib/__tests__/auth-paths.test.ts` | — |

### V13.3 Secret Management

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 13.3.1 | 2 | A secrets-management solution for backend secrets | N/A | The frontend's only secret is the optional `SENTRY_DSN`, read from the environment (`src/lib/env.ts:178-180`); where the deployment keeps it is the VPS's (#194) | ADR-0024 | nothing enforces it (N/A) | — |
| 13.3.2 | 2 | Least privilege on access to secrets | N/A | As 13.3.1; no file found | — | nothing enforces it (N/A) | — |

### V13.4 Unintended Information Leakage

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 13.4.1 | 1 | No source-control metadata deployed | Met | `.git/` is excluded from the image's build context (`.dockerignore:12`), and the runtime stage copies only the standalone output (`Dockerfile:47-49`); P-08 found no `.git` in the image, and `/.git/HEAD` answers 404 | ADR-0048 | nothing enforces it | — |
| 13.4.2 | 2 | Debug modes off in production | Met | The image sets `NODE_ENV=production` (`Dockerfile:38`); `'unsafe-eval'` and debug logging exist only outside it (`src/lib/csp.ts:48`, `src/lib/logger.ts:165`) | ADR-0026 | `src/lib/__tests__/csp.test.ts` | — |
| 13.4.3 | 2 | No directory listings | Met | Next serves only built routes and `public/` files, with no listing: P-08's directory paths redirect (308) to a path that answers 404. No file found | — | nothing enforces it | — |
| 13.4.4 | 2 | HTTP `TRACE` not supported in production | Met | The proxy exports `GET`, `POST`, `PUT`, `PATCH`, `DELETE` and `OPTIONS` only (`src/app/api/proxy/[...path]/route.ts:361-366`); P-08: the server answers `TRACE` with a plain 500 that reflects nothing, and `TRACK` with 400 | — | nothing enforces it | — |
| 13.4.5 | 2 | Internal documentation and monitoring endpoints not exposed | Met | `docs/` is not in the image (`.dockerignore:19`); the telemetry routes only accept reports (`src/lib/telemetry-intake.ts:42-69`) | — | nothing enforces it | — |

## V14 Data Protection

### V14.1 Data Protection Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 14.1.1 | 2 | Sensitive data identified and classified by protection level | Partial | The assets are listed in this run's threat model; the rules cover tokens and logs (`.claude/rules/security.md:15-28`, `:72`). No standing classification of the data the app handles | — | nothing enforces it | T-27 |
| 14.1.2 | 2 | Each protection level has documented requirements | Partial | As 14.1.1: requirements exist for tokens and log content (`.claude/rules/security.md:32-37`, `:72`), not per level | — | nothing enforces it | T-27 |

### V14.2 General Data Protection

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 14.2.1 | 1 | Sensitive data only in bodies and headers, never in URLs | Not met (S-04) | Tokens travel in cookies and headers. The single-use reset and verification tokens arrive in an emailed link's query (`src/lib/routes.ts:100-102`), which the `Referrer-Policy` keeps off other origins (`next.config.ts:45-46`) and the logger strips (`src/lib/scrub-text.ts:17-33`). P-09 found a case where sensitive data does reach a URL; details withheld (`SECURITY.md`) | ADR-0027 | `src/lib/__tests__/logger.test.ts` | T-33 |
| 14.2.2 | 2 | Sensitive data not cached in server components | Met | Every page renders per request (`src/app/layout.tsx:31-33`); outbound auth calls are `no-store` (`src/lib/auth-refresh.ts:91`, `src/app/api/auth/logout/route.ts:55`) | ADR-0026 | nothing enforces it | — |
| 14.2.3 | 2 | Sensitive data not sent to untrusted parties such as trackers | Met | No analytics or tracker in the client; Sentry runs on the server only, with every collection category off (`src/lib/monitoring/server.ts:39-46`) | ADR-0024 | `src/lib/__tests__/logger.test.ts` | — |
| 14.2.4 | 2 | Controls for encryption, retention, logging and privacy of sensitive data | Partial | Logging is controlled (`src/lib/logger.ts:84-101`); retention and privacy rules for the data the app handles are not written down | ADR-0027 | `src/lib/__tests__/logger.test.ts` | T-27 |

### V14.3 Client-side Data Protection

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 14.3.1 | 1 | Authenticated data cleared from the client when the session ends | Partial | Sign-out clears both cookies (`src/app/api/auth/logout/route.ts:65-67`) and the profile (`src/features/auth/hooks/logout.mutation.ts:21-24`), then navigates client-side (`src/app/(app)/_components/useSignOut.ts:28`): other query data and the router cache stay in memory until a full load. No `Clear-Site-Data` | ADR-0020 | nothing enforces it | T-25 |
| 14.3.2 | 2 | `Cache-Control: no-store` on sensitive responses | Partial | Set on revival's answers (`src/app/api/auth/revive/route.ts:78`, `:137`, `:145`); the proxy sets no `Cache-Control` of its own. P-07: pages answer `private, no-cache, no-store`; JSON relayed through the proxy (profile, categories, organizations) carries no `Cache-Control` at all | — | nothing enforces it | T-28 |
| 14.3.3 | 2 | Browser storage holds no sensitive data beyond session tokens | Met | `localStorage` holds the theme and the list mode only (`src/app/global-error.tsx:41`, `src/hooks/useListMode.ts:33`); tokens are httpOnly cookies | ADR-0025 | nothing enforces it | — |

## V15 Secure Coding and Architecture

### V15.1 Secure Coding and Architecture Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 15.1.1 | 1 | Risk-based remediation time frames for vulnerable components | Partial | A high or critical advisory in a production dependency blocks every pull request (`docs/explanation/decisions/adr-0023-pull-requests-block-on-production-advisories-only.md:25`); no time frame is documented for development dependencies or lower severities | ADR-0023 | CI: `security` | T-29 |
| 15.1.2 | 2 | An SBOM of third-party libraries is maintained | Not met (S-08) | None is produced; the lockfile is the only inventory (`package-lock.json:1`). Measured once by P-10: a CycloneDX 1.7 SBOM of the image lists 187 components | — | nothing enforces it | T-15 |
| 15.1.3 | 2 | Resource-demanding functionality identified, with its protections | Partial | The telemetry intakes' limits are documented (`.claude/rules/security.md:76`). The API proxy: details withheld (`SECURITY.md`), see T-06 | — | nothing enforces it | T-06 |

### V15.2 Security Architecture and Dependencies

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 15.2.1 | 1 | No component past its remediation time frame | Partial | `npm audit --omit=dev --audit-level=high` blocks pull requests (`.github/workflows/test.yml:279`), and the nightly run covers all dependencies (`.github/workflows/dependency-audit.yml:24`); both rerun on the audited commit in phase 6. Neither sees the image: P-10 found Alpine packages with fixed high advisories, and a vulnerable `tar`, `glob` and `minimatch` in the base image's own npm | ADR-0023 | CI: `security`, `dependency-audit` | T-34 |
| 15.2.2 | 2 | Defences against loss of availability from resource-demanding functionality | Not met (S-01) | Details withheld (`SECURITY.md`); a private advisory carries them | — | nothing enforces it | T-06 |
| 15.2.3 | 2 | Production holds only required functionality, no test code | Partial | The image carries no devDependencies, checked by the smoke test (`scripts/image-smoke.sh:101-110`); dummy-data actions are off unless a flag is set (`src/lib/env.ts:75`). But the runtime stage inherits npm and corepack from the base image, which the server never runs (P-10, P-11) | ADR-0048 | docker:smoke (`scripts/image-smoke.sh`) | T-34 |

### V15.3 Defensive Coding

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 15.3.1 | 1 | Only the required subset of an object's fields returned | N/A | Response bodies are the backend's, relayed as sent on success; the proxy filters error bodies to an allowlist (`src/lib/proxy-error-body.ts:60`). Owned by lakira-backend | ADR-0034 | nothing enforces it (N/A) | — |
| 15.3.2 | 2 | Outbound calls do not follow redirects unless intended | Partial | The proxy does not follow them (`src/app/api/proxy/[...path]/route.ts:157`); the refresh and sign-out calls use `fetch`'s default, which follows (`src/lib/auth-refresh.ts:88-95`, `src/app/api/auth/logout/route.ts:52-56`) | — | nothing enforces it | T-30 |
| 15.3.3 | 2 | Mass assignment prevented | N/A | Owned by lakira-backend; no file found | — | nothing enforces it (N/A) | — |
| 15.3.4 | 2 | Proxies pass the user's original address from trusted fields | Met | The rightmost `X-Forwarded-For` entry, the reverse proxy's, and only a bare IP (`src/lib/client-address.ts:21-31`); the browser's own forwarded headers are dropped (`src/app/api/proxy/[...path]/route.ts:40-48`) | ADR-0049, ADR-0050 | `src/lib/__tests__/client-address.test.ts` | — |
| 15.3.5 | 2 | Correct types, and strict equality and comparison | Met | TypeScript runs strict (`tsconfig.json:7`); loose equality appears only as the `== null` idiom. No lint rule (`eqeqeq` is unset) | — | gate: `typecheck` | T-16 |
| 15.3.6 | 2 | JavaScript written to prevent prototype pollution | Met | Untrusted JSON is copied key by key into new objects, never merged (`src/lib/proxy-error-body.ts:60`, `src/lib/logger.ts:84-101`) | ADR-0034 | `src/lib/__tests__/proxy-error-body.test.ts` | — |
| 15.3.7 | 2 | Defences against HTTP parameter pollution | N/A | The proxy forwards every query parameter as received (`src/app/api/proxy/[...path]/route.ts:109-111`); the backend parses them. Owned by lakira-backend | — | nothing enforces it (N/A) | — |

V15.4 holds Level 3 requirements only.

## V16 Security Logging and Error Handling

### V16.1 Security Logging Documentation

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16.1.1 | 2 | An inventory of the logging at each layer | Partial | The sinks and the scrubbing are documented (`.claude/rules/security.md:67-76`); no inventory of the events themselves (`proxy.*`, `auth.*`, `csp.*`, `telemetry.*`) | ADR-0024, ADR-0027 | nothing enforces it | T-31 |

### V16.2 General Logging

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16.2.1 | 2 | Each entry carries when, where, who and what | Partial | Every line has a level, an event name and a UTC time (`src/lib/logger.ts:166-171`); proxy lines add the path and method (`src/app/api/proxy/[...path]/route.ts:102-105`). None names the user, by design | ADR-0027 | `src/lib/__tests__/logger.test.ts` | T-31 |
| 16.2.2 | 2 | Synchronised time sources, timestamps in UTC | Met | `new Date().toISOString()` (`src/lib/logger.ts:170`) | — | `src/lib/__tests__/logger.test.ts` | — |
| 16.2.3 | 2 | Logs go only to documented destinations | Met | stdout and, when configured, Sentry (`src/lib/logger.ts:135`, `src/lib/monitoring/server.ts:29`; `.claude/rules/security.md:71`) | ADR-0024 | lint: `no-restricted-imports` for `@sentry/*` | — |
| 16.2.4 | 2 | Logs in a common, machine-readable format | Met | One JSON object per line (`src/lib/logger.ts:135`) | ADR-0027 | `src/lib/__tests__/logger.test.ts` | — |
| 16.2.5 | 2 | Sensitive data logged per its protection level | Met | Fields redacted by key, strings scrubbed of emails, bearer values, token shapes and queries (`src/lib/logger.ts:52`, `:84-101`; `src/lib/scrub-text.ts:28-42`) | ADR-0027 | `src/lib/__tests__/logger.test.ts` | — |

### V16.3 Security Events

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16.3.1 | 2 | Every authentication operation logged, success and failure | Partial | A session issued, refreshed, revived or ended is logged (`src/app/api/proxy/[...path]/route.ts:263`, `:346`; `src/app/api/auth/revive/route.ts:121`, `:131`, `:141`). A failed sign-in passes through unlogged; the backend logs it | — | nothing enforces it | T-31 |
| 16.3.2 | 2 | Failed authorisation attempts logged | Met | A request refused for lack of a session is logged (`src/app/api/proxy/[...path]/route.ts:121`); a 403 is the backend's to log | — | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 16.3.3 | 2 | Documented security events, and attempts to bypass controls, logged | Met | A refused path (`src/app/api/proxy/[...path]/route.ts:102`), a CSP violation (`src/app/api/security/csp-report/route.ts:75`), a suppressed telemetry burst (`src/lib/telemetry-intake.ts:52`) | ADR-0026 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |
| 16.3.4 | 2 | Unexpected errors and control failures logged | Met | An unreachable backend at `error` (`src/app/api/proxy/[...path]/route.ts:194`), an unusable issued token (`:255`), a request error (`src/lib/monitoring/server.ts:75`) | ADR-0024 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |

### V16.4 Log Protection

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16.4.1 | 2 | Logged data encoded against log injection | Met | Each entry is serialised as one JSON line, so a newline in a field cannot start a new entry (`src/lib/logger.ts:135`) | ADR-0027 | `src/lib/__tests__/logger.test.ts` | — |
| 16.4.2 | 2 | Logs protected from unauthorised access and change | N/A | Log storage is the VPS's (#194); no file found | ADR-0047 | nothing enforces it (N/A) | — |
| 16.4.3 | 2 | Logs sent to a logically separate system | Partial | Errors go to Sentry when it is configured (`src/lib/monitoring/server.ts:29`); `info` and `warn` stay on stdout, and where the VPS ships them is not decided (#194) | ADR-0024 | nothing enforces it | T-31 |

### V16.5 Error Handling

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16.5.1 | 2 | A generic message for unexpected or security-sensitive errors | Met | Error bodies are rebuilt from an allowlist (`src/lib/proxy-error-body.ts:60`); the proxy's own errors are fixed sentences (`src/app/api/proxy/[...path]/route.ts:59-71`); route errors show fixed copy and a digest (`src/components/ui/RouteErrorPanel.tsx:1`) | ADR-0034 | `src/lib/__tests__/proxy-error-body.test.ts` | — |
| 16.5.2 | 2 | Secure operation when an external resource fails | Met | An unreachable backend is a 502 that keeps the session (`src/app/api/proxy/[...path]/route.ts:190-206`, `:273-277`); revival during an outage keeps it too (`src/app/api/auth/revive/route.ts:120-123`) | ADR-0054 | `src/app/api/auth/revive/__tests__/route.test.ts` | — |
| 16.5.3 | 2 | Fails securely, never open | Met | A success without a usable token clears the session (`src/app/api/proxy/[...path]/route.ts:247-258`); a missing API base throws in production rather than calling `undefined` (`src/lib/env.ts:146-151`) | ADR-0025 | `src/app/api/proxy/[...path]/__tests__/route.test.ts` | — |

## V17 WebRTC

No WebRTC in `src/`: no `RTCPeerConnection` or `getUserMedia`. Every row is N/A for that reason.

| ID | L | Requirement | Grade | Evidence | ADR | Enforced by | Threat |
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
whole.

| ID | Outcome | Grade | Evidence | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- |
| GV.PO-01 | A policy for managing cybersecurity risk is established and communicated | Met | `SECURITY.md:1-78` for reporters; `.claude/rules/security.md:1` for contributors, with the decisions behind it in the ADR registry | nothing enforces it | — |
| GV.SC | Supply-chain risk is managed | Partial | Every action is pinned by SHA and updated weekly (`.github/dependabot.yml:6-9`); install scripts are opt-in (`package.json:131-136`); production advisories block pull requests (`.github/workflows/test.yml:279`). npm dependencies are bumped by hand, by decision (`.github/dependabot.yml:3`), and Dependabot security updates are off (D-03) | CI: `security`, `dependency-audit` | T-12 |
| ID.RA-01 | Vulnerabilities in assets are identified, validated and recorded | Partial | `npm audit` on every pull request and nightly (`.github/workflows/test.yml:279`, `.github/workflows/dependency-audit.yml:24`); Dependabot alerts are on. No code scanning, and this program's last complete run was a year before this one (`docs/internal/audits/README.md:9`) | CI: `security`, `dependency-audit` | T-14 |
| ID.RA-08 | Processes for receiving and responding to vulnerability disclosures exist | Met | Private vulnerability reporting, switched on 2026-11-28 (#216), with an acknowledgement target and scope (`SECURITY.md:3-43`) | nothing enforces it | — |
| ID.IM-02 | Improvements are identified from security tests and assessments | Met | Every finding becomes an issue, and a fix closes it (`docs/explanation/decisions/adr-0044-every-task-starts-from-an-issue.md:1`); the 2026-11-14 run's findings were fixed as #218 to #226 | nothing enforces it | — |
| PR.AA | Identities, credentials and access are managed | N/A | Owned by lakira-backend; the frontend's part is graded under ASVS V6 to V8 above | nothing enforces it (N/A) | — |
| PR.DS-02 | Data in transit is protected | Partial | Graded under ASVS V12: HSTS and `Secure` cookies hold, the backend hop's scheme is configuration only (`src/lib/env.ts:139-155`) | nothing enforces it | T-26 |
| PR.PS-01 | Configuration management practices are established and applied | Partial | The app's configuration is code and reviewed (`next.config.ts:43-86`, `Dockerfile:7-57`); the repository's security settings are off: secret scanning, push protection, validity checks and Dependabot security updates (D-03) | nothing enforces it | T-13 |
| PR.PS-02 | Software is maintained, replaced and removed commensurate with risk | Partial | As GV.SC; the base image is taken by tag (`Dockerfile:7`, `:37`) | CI: `security` | T-08, T-12 |
| PR.PS-04 | Log records are generated and made available for continuous monitoring | Partial | Graded under ASVS V16: structured, scrubbed lines (`src/lib/logger.ts:135`); errors to Sentry when configured; other levels stay on the host | `src/lib/__tests__/logger.test.ts` | T-31 |
| PR.PS-06 | Secure software development practices are integrated | Met | Every gate runs on every pull request behind one required check (`.github/workflows/test.yml:361`); the rules are in `.claude/rules/security.md:1`. The lint gaps are T-16 | CI: `ci` | T-16 |
| DE.CM-09 | Software and runtime environments are monitored for adverse events | Partial | `gitleaks` over full history on every push (`.github/workflows/test.yml:325`); CSP violations logged (`src/app/api/security/csp-report/route.ts:75`); Sentry on error. GitHub secret scanning and push protection are off; nothing scans the image | CI: `secret-scan` | T-13, T-15 |

## Appendix B — SLSA v1.0 build track

The production image is built in CI on every pull request and push (`.github/workflows/test.yml:307-320`)
but not published: deployment waits on #194. The levels are graded for the image that job
builds.

| ID | Requirement | Grade | Evidence | Enforced by | Threat |
| --- | --- | --- | --- | --- | --- |
| Build L1 | Provenance describing how the artefact was built exists | Not met (S-08) | No provenance or attestation step in any workflow (`.github/workflows/test.yml:307-320`) | nothing enforces it | T-15 |
| Build L2 | A hosted build platform generates and signs the provenance | Not met (S-08) | The build runs on GitHub-hosted runners (`.github/workflows/test.yml:309`), but nothing is generated or signed | nothing enforces it | T-15 |
| Build L3 | The build platform is hardened against tampering between runs | N/A | Graded once L2 holds; no file found | nothing enforces it (N/A) | — |
| Pins | Every build dependency is pinned | Partial | Actions by commit SHA (`.github/workflows/test.yml:315`); npm by lockfile (`package-lock.json:1`); the base image by tag, not digest (`Dockerfile:7`, `:37`) | nothing enforces it | T-08 |
| Token scope | The build's credentials are least-privilege | Partial | The image job sets `contents: read` (`.github/workflows/test.yml:311-312`); `test.yml` has no workflow-level `permissions:` and relies on the repository default of `read` | nothing enforces it | T-10 |
| Checkout | Credentials do not persist into later steps | Partial | The image job sets `persist-credentials: false` (`.github/workflows/test.yml:317`); 11 of 15 checkouts across the workflows do not | nothing enforces it | T-11 |
| Install scripts | Dependency install scripts cannot run unbidden | Met | `allowScripts` allows `cypress` only (`package.json:131-136`) | nothing enforces it | — |

## Summary

Counted from the rows above. The ASVS totals are checked against the pinned chapter files: every
Level 1 and Level 2 requirement is present, once.

| Chapter | Met | Partial | Not met | N/A | Rows |
| --- | --- | --- | --- | --- | --- |
| V1 Encoding and Sanitization | 8 | 1 | 0 | 18 | 27 |
| V2 Validation and Business Logic | 3 | 1 | 0 | 7 | 11 |
| V3 Web Frontend Security | 11 | 4 | 2 | 2 | 19 |
| V4 API and Web Service | 0 | 2 | 0 | 8 | 10 |
| V5 File Handling | 0 | 0 | 0 | 9 | 9 |
| V6 Authentication | 10 | 0 | 2 | 23 | 35 |
| V7 Session Management | 6 | 1 | 2 | 9 | 18 |
| V8 Authorization | 2 | 0 | 0 | 5 | 7 |
| V9 Self-contained Tokens | 2 | 0 | 0 | 5 | 7 |
| V10 OAuth and OIDC | 0 | 0 | 0 | 29 | 29 |
| V11 Cryptography | 1 | 0 | 1 | 12 | 14 |
| V12 Secure Communication | 1 | 3 | 0 | 5 | 9 |
| V13 Configuration | 10 | 0 | 0 | 3 | 13 |
| V14 Data Protection | 3 | 5 | 1 | 0 | 9 |
| V15 Secure Coding and Architecture | 3 | 5 | 2 | 3 | 13 |
| V16 Security Logging and Error Handling | 11 | 4 | 0 | 1 | 16 |
| V17 WebRTC | 0 | 0 | 0 | 7 | 7 |
| **Total** | **71** | **26** | **10** | **146** | **253** |

Of the 107 requirements this codebase answers for (253 less the 146 N/A), 71 are met (66%), 26
partly met and 10 not met. The probes of phase 4 ([probe log](probe-log.md)) moved 14.2.1, 15.2.1
and 15.2.3 from Met to Partial; phase 3 alone graded 74, 25 and 8. Phase 5 moved 3.5.1 and
14.2.1 from Partial to Not met once their findings were confirmed ([findings log](findings-log.md)).
The Not met rows:

| ID | What | Owner | Threat | Finding |
| --- | --- | --- | --- | --- |
| 3.3.3 | No `__Host-` prefix on either cookie | frontend | T-17 | S-14 |
| 3.5.1 | Cross-site request forgery, details withheld | frontend | T-04, T-07 | S-02 |
| 6.2.1 | Password minimum of 6, not 8 | backend, then frontend | T-20 | S-15 |
| 6.2.2 | No way to change a password | frontend | T-21 | S-16 |
| 7.3.1 | No inactivity timeout | backend | T-23 | S-17 |
| 7.5.2 | No view of active sessions | backend and frontend | T-24 | S-18 |
| 11.5.1 | CSP nonce of 122 bits, from a UUID | frontend | T-32 | S-20 |
| 14.2.1 | Sensitive data in URLs, details withheld | frontend | T-33 | S-04 |
| 15.1.2 | No SBOM | frontend | T-15 | S-08 |
| 15.2.2 | Resource exhaustion at the API proxy, details withheld | frontend | T-06 | S-01 |
