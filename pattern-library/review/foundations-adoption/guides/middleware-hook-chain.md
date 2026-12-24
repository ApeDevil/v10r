# Middleware hook chain: adoption guide

Read `blank-project.md` first. v10r runs twenty handlers; a small app needs these, in this order.

| Handler | Why here | v10r file |
|---|---|---|
| Request id | First, so every later answer has one. Made on the server, a client's own is ignored | `src/lib/server/http/request-timing.hook.ts` (stamps `locals` only; set the response header yourself) |
| Security headers | Above every handler that can refuse, so refusals carry them | `src/lib/server/security/page-security-headers.ts` |
| Cross-site form check | Before any work | `isCrossSiteFormSubmission` in `src/lib/server/security/csrf.ts` |
| Body size floor | Before anything reads the body | `src/lib/server/http/body.ts` |
| Rate limit for sign-in | Before the password check | `createLocalLimiter`, `rateLimitResponse` in `src/lib/server/http/rate-limit.ts`; `src/lib/server/abuse/ip-bucket.ts` |
| CSRF for JSON | Writes need `X-Requested-With` and an `Origin` or `Referer` of this host | `needsCsrf`, `isSameHost` in `csrf.ts` |
| Session, then guard | The guard needs the user | `sessionPopulate` in `src/hooks.server.ts` |

**Must hold**

1. A handler answers with a `Response`. A throw leaves the chain and loses the outer headers.
2. SvelteKit makes its own cross-site form check before any hook, so its 403 has none of your headers. Either accept that, or set
   `csrf: { trustedOrigins: ['*'] }` **and** keep the form check above. The option alone is a hole.
3. SvelteKit sends its `csp` only on rendered pages. Set a fallback policy (`default-src 'none'; frame-ancestors 'none'`) when the
   response has no `content-security-policy`.
4. `handle` never sees static files, the trailing-slash 308, `/_app` 404s, and redirects of page-data requests. "Every response"
   beyond the routes belongs to the server or CDN in front.
5. Guard by `event.route.id`, not by the raw path. Pages: 303 to sign-in. API: 401. Choose the routes of the write check the same way.
6. A guarded page has a `+page.server.ts` load, or a client-side visit never asks the server.
7. `event.getClientAddress()` is the only address to limit by. Behind a proxy set `ADDRESS_HEADER`, or all visitors share one bucket. 429 carries `Retry-After`.
8. `handleError` returns a fixed message and an id; the cause goes to the log.

The app's own client sends `X-Requested-With: fetch` on every write.

**Ignore in `docs/blueprint/middleware.md`**: the example order "rate limit, i18n, auth" (its 429 has no headers).

**Added from the retest, not tested again**

- Too large a body: answer 413 but read on and drop the rest. Cancelling the reader with `adapter-node` resets the connection before the answer arrives.
- A starter policy needs `style-src-attr 'unsafe-inline'`, or SvelteKit's route announcer is reported as a violation.
- The form check covers what a browser sends without asking first: `application/x-www-form-urlencoded`, `multipart/form-data`, `text/plain`; SvelteKit 3.7 adds `text/ping` and requests with no type.
- A response with immutable headers (from `fetch`, `Response.redirect`) is copied to add headers, not skipped.
- `getClientAddress()` throws when `ADDRESS_HEADER` is set and the header is missing: catch it and use one shared bucket.
- `rate-limit.ts` and `body.ts` bring `src/lib/server/http/response.ts`. A fair start for sign-in is 5 tries a minute.
