# Middleware

SvelteKit hooks for request interception, authentication, and cross-cutting concerns.

## Overview

| Hook | Purpose | File |
|------|---------|------|
| `handle` | Intercept every request | `hooks.server.ts` |
| `handleFetch` | Intercept server-side fetches | not used here |
| `handleError` | Global error handler | `hooks.server.ts` |

This project does not use a `reroute` hook — locale routing lives in the route tree (`[[locale=locale]]` catch-all); see [i18n.md](./i18n.md).

**`handle` sequence order** (`src/hooks.server.ts` is the SSOT; `handle-chain.gate.test.ts` holds it): see [Full Example](#full-example). Three recorders wrap the chain, security headers come next (they stamp the trusted IP), rate limiting lives inside the auth handler, and CSRF runs **after** auth.

**A hook answers by returning a `Response`, never by throwing.** `resolve()` does not throw: it turns a route's error into a response. An error thrown by a hook itself is fatal in SvelteKit: it is answered outside the chain, so what an outer handler adds after `resolve` (security headers, `Server-Timing`) is missing. The same gate refuses `error`, `redirect` and `fail` in hook files.

---

## Handle Hook

The `handle` hook intercepts every request before it reaches routes.

### Basic Structure

```typescript
// src/hooks.server.ts
import type { Handle } from '@sveltejs/kit/hooks';

export const handle: Handle = async ({ event, resolve }) => {
  // Before route handler
  console.log(`${event.request.method} ${event.url.pathname}`);

  // Call the route
  const response = await resolve(event);

  // After route handler
  return response;
};
```

### Setting Request Context

Use `event.locals` to pass data through the request lifecycle:

```typescript
// src/hooks.server.ts
export const handle: Handle = async ({ event, resolve }) => {
  // Set request ID for tracing
  event.locals.requestId = crypto.randomUUID();

  // Set timestamp
  event.locals.requestTime = Date.now();

  return resolve(event);
};
```

```typescript
// src/app.d.ts
declare global {
  namespace App {
    interface Locals {
      requestId: string;
      requestTime: number;
      user: User | null;
    }
  }
}
```

---

## Composing Multiple Handlers

Use `sequence()` to chain multiple handlers. **Order matters.**

```typescript
// src/hooks.server.ts
import { type Handle, sequence } from '@sveltejs/kit/hooks';

const rateLimitHandle: Handle = async ({ event, resolve }) => {
  // Check rate limit first (before expensive auth checks)
  const ip = event.getClientAddress();
  if (isRateLimited(ip)) {
    return new Response('Too Many Requests', { status: 429 });
  }
  return resolve(event);
};

const i18nHandle: Handle = async ({ event, resolve }) => {
  // Detect locale from URL or Accept-Language
  const locale = detectLocale(event);
  event.locals.locale = locale;
  return resolve(event);
};

const authHandle: Handle = async ({ event, resolve }) => {
  // Verify session, set user
  const session = await getSession(event);
  event.locals.user = session?.user ?? null;
  return resolve(event);
};

// Order: rate limit → i18n → auth
export const handle = sequence(
  rateLimitHandle,
  i18nHandle,
  authHandle
);
```

### Execution Order

```
Request
  ↓
rateLimitHandle (before)
  ↓
i18nHandle (before)
  ↓
authHandle (before)
  ↓
Route handler (+page.server.ts / +server.ts)
  ↓
authHandle (after)
  ↓
i18nHandle (after)
  ↓
rateLimitHandle (after)
  ↓
Response
```

---

## Better Auth Integration

Better Auth provides a SvelteKit handler.

> **Pin the IP source.** `ipAddressHeaders` is pinned to a single trusted header so Better Auth never reads the attacker-mutable `x-forwarded-for` chain.

```typescript
// src/lib/server/auth/index.ts
import { betterAuth } from 'better-auth';

export const auth = betterAuth({
  // ... other config
  advanced: {
    ipAddress: {
      // Single trusted source — stamped once in securityHeaders
      ipAddressHeaders: ['x-client-ip'],
    },
  },
});
```

`x-client-ip` is stamped once in the `securityHeaders` handler from `event.getClientAddress()` (the platform-trusted source) before any handler runs. Better Auth reads only that stamp, not the forwarded-for chain a client can spoof.

### Hook Integration

```typescript
// src/hooks.server.ts
import { sequence } from '@sveltejs/kit/hooks';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { auth } from '#lib/server/auth/index.ts';
import type { Handle } from '@sveltejs/kit/hooks';

// Rate limiting
const rateLimitHandle: Handle = async ({ event, resolve }) => {
  // Implementation
  return resolve(event);
};

// Better Auth handler
const authHandle: Handle = async ({ event, resolve }) => {
  // Let Better Auth handle /api/auth/* routes
  const authResponse = await svelteKitHandler({ auth, event });
  if (authResponse) {
    return authResponse;
  }

  // For other routes, populate locals
  const session = await auth.api.getSession({
    headers: event.request.headers
  });
  event.locals.user = session?.user ?? null;
  event.locals.session = session?.session ?? null;

  return resolve(event);
};

export const handle = sequence(rateLimitHandle, authHandle);
```

---

## Rate Limiting

Limiters are built by the `createLimiter` factory over `@upstash/ratelimit` (sliding window) backed by Upstash Redis. There is no global hook limiter: the hook limits `/api/auth/*` only. Without Redis each limiter counts in process memory, so it still limits, per instance. See [abuse/rate-limits.md](./abuse/rate-limits.md) for the factory and the full limiter table; do not redefine limiters here.

The `authHandler` hook picks a limiter per kind of auth request, keys it on the client IP (an IPv6 address by its /64), then applies a second per-account limiter on the two-factor verify paths:

```typescript
// src/hooks.server.ts (abridged)
const limiter = authLimiters[authRateLimitBucket(path)];
const { success, reset } = await limiter.limit(normalizeIpKey(event.locals.clientIp) ?? event.locals.clientIp);
if (!success) return authRateLimited(event, reset, 'Too many requests. Please try again later.');
```

`event.locals.clientIp` is stamped once, in `securityHeaders`, before any other handler reads it; downstream code reads it rather than re-deriving from attacker-mutable request headers. The per-email and captcha gates run in a separate `authCaptchaGate` handler — see [abuse/rate-limits.md](./abuse/rate-limits.md).

---

## CORS

For API routes that need cross-origin access:

```typescript
// src/hooks.server.ts
const ALLOWED_ORIGINS = new Set([
  'https://example.com',
  'https://app.example.com'
]);

const corsHandle: Handle = async ({ event, resolve }) => {
  const origin = event.request.headers.get('origin'); // lowercase per HTTP spec

  // Handle preflight
  if (event.request.method === 'OPTIONS') {
    if (origin && ALLOWED_ORIGINS.has(origin)) {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
          'Access-Control-Allow-Credentials': 'true', // Required for credentialed requests
          'Access-Control-Max-Age': '86400'
        }
      });
    }
    return new Response(null, { status: 403 });
  }

  const response = await resolve(event);

  // Add CORS headers to actual response
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    try {
      response.headers.set('Access-Control-Allow-Origin', origin);
      response.headers.set('Access-Control-Allow-Credentials', 'true');
    } catch {
      // Headers immutable (e.g., redirect response)
    }
  }

  return response;
};
```

---

## Security Headers

Add security headers to all responses:

```typescript
// src/hooks.server.ts
const securityHandle: Handle = async ({ event, resolve }) => {
  const response = await resolve(event);

  // Some responses (e.g., redirects) have immutable headers
  try {
    response.headers.set('X-Frame-Options', 'DENY');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.headers.set('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

    // CSP - consider using nonce mode in the sveltekit() options (vite.config.ts) instead
    // response.headers.set('Content-Security-Policy', "...");
  } catch {
    // Headers immutable, return as-is
  }

  return response;
};
```

> **Live header set.** The running `securityHeaders` handler also emits `Cross-Origin-Opener-Policy: same-origin-allow-popups` (OAuth popups still work), `Cross-Origin-Resource-Policy: same-site`, and `X-DNS-Prefetch-Control: off`. It conditionally adds `Cache-Control: no-store, private` on authed-or-`/api/` responses (guarded by `!response.headers.has('Cache-Control')` so an explicit per-route setter wins) and `Clear-Site-Data` on a successful `/api/auth/sign-out`. See [system-abstraction.md](../system-abstraction.md#security-headers-set) for the full table.

> **CSP** is configured in the `sveltekit({ csp })` options in `vite.config.ts`, not in this handler. `img-src` is restricted to explicit origins (`self`, `data:`, `blob:`, R2, `basemaps.cartocdn.com`, `avatars.githubusercontent.com`) rather than a blanket `https:`. `style-src` still requires `'unsafe-inline'` — Svelte transitions inject inline styles, a known constraint. For SSR pages prefer `csp.mode: 'auto'` (nonces) over the `'unsafe-inline'` fallback shown above, which provides no XSS protection.

---

## Handle Fetch

Intercept server-side `fetch()` calls:

```typescript
// src/hooks.server.ts
import type { HandleFetch } from '@sveltejs/kit/hooks';

export const handleFetch: HandleFetch = async ({ request, fetch, event }) => {
  // Forward cookies to same-origin API calls
  // Create new Request to avoid mutating the original
  if (request.url.startsWith(event.url.origin)) {
    const cookie = event.request.headers.get('cookie');
    if (cookie) {
      request = new Request(request, {
        headers: new Headers(request.headers)
      });
      request.headers.set('cookie', cookie);
    }
  }

  // Add auth header for external API
  if (request.url.startsWith('https://api.external.com')) {
    request = new Request(request, {
      headers: new Headers(request.headers)
    });
    request.headers.set('Authorization', `Bearer ${process.env.EXTERNAL_API_KEY}`);
  }

  return fetch(request);
};
```

---

## Handle Error

Global error handler. It receives every error except redirects, tagged with `kind` (`app` · `framework` · `validation` · `unknown`); there is no top-level `status`/`message`.

```typescript
// src/hooks.server.ts — the body is reportServerError in src/lib/server/http/error-report.ts
import type { HandleServerError } from '@sveltejs/kit/hooks';

export const handleError: HandleServerError = async ({ kind, error, event }) => {
  // app errors are error() on purpose — keep their body, log nothing
  if (kind !== 'unknown') return;

  const errorId = crypto.randomUUID();

  // Log to console (or Sentry, etc.)
  console.error({ errorId, path: event.url.pathname, error });

  // Return safe error info to client
  return { message: 'Internal Server Error', errorId };
};
```

v10r also logs non-404 `framework` errors; see [error-handling.md](./error-handling.md#handle-error-hook).

See [error-handling.md](./error-handling.md) for comprehensive error handling patterns.

---

## Scheduler Bootstrap

The in-process job scheduler starts from `hooks.server.ts`, only where the process outlives a request:

```typescript
// src/hooks.server.ts
if (platform.persistent) {
  await import('#lib/server/jobs/scheduler.ts');
}
```

The module guards against duplicate intervals (HMR). A static import would pull its whole graph into every serverless cold start.

See [deployment.md](./deployment.md#scheduled-jobs) for the full jobs system.

---

## Full Example

The live composition, mirrored from `src/hooks.server.ts`:

```typescript
export const handle = sequence(
  requestTiming,         // request id + span recorder; wraps everything
  requestDeadline,       // latency budget
  queryCensus,           // counts the request's queries, auth included
  securityHeaders,       // client-IP stamp + response security headers
  crossSiteFormCheck,    // 403 on a cross-site form post
  bodySizeFloor,         // 413 on a declared oversize, before anything reads it
  stripBaseLocalePrefix, // 308 /en/* → /*
  crawlableAddressOnly,  // 302 crawlers off reader-state addresses
  docsMarkdown,          // agent-facing .md layer over /docs
  loadStyle,             // skips /api/ and internal subrequests
  i18n,                  // Paraglide locale + transformPageChunk
  authCaptchaGate,       // ALTCHA on email-sending auth routes
  authHandler,           // rate limit + Better Auth; answers /api/auth/* itself
  csrfProtection,        // mutating /api/*: custom header + same-host Origin/Referer
  sessionPopulate,       // session → locals; path-gated grants
  dynamicRenderBudget,   // 503 once a page has spent its renders on this instance
  consentLoader,
  debugOwnerLoader,
  devRouteGuard,
  analyticsCollector,
);

export const handleError = reportServerError; // src/lib/server/http/error-report.ts
```

Why the order is what it is:

1. The recorders read nothing from the request before `resolve`, so they may sit above the IP stamp.
2. `securityHeaders` stamps `locals.clientIp` and `x-client-ip` before any handler that keys on an address; its headers are added after `resolve`.
3. Whatever refuses cheaply (`crossSiteFormCheck`, `bodySizeFloor`) sits above `authHandler`, which ends `/api/auth/*` without calling `resolve`.
4. `docsMarkdown` sits above the cookie writers, because a `Set-Cookie` would void its shared caching.
5. `sessionPopulate` precedes every handler that reads `locals.user`.

---

## TypeScript Definitions

```typescript
// src/app.d.ts
import type { User, Session } from 'better-auth';
import type { GrantKind } from '#lib/server/auth/grants.ts';

declare global {
  namespace App {
    interface Locals {
      // abridged — the full list is src/app.d.ts
      user: User | null;
      session: Session | null;
      grants: GrantKind[];   // active capability grants for this user; [] if unauthenticated
      locale: string;
      requestId: string;
      clientIp: string | null;
    }
    interface Error {
      message: string;
      errorId?: string;
    }
    interface PageData {}
    interface PageState {}
    interface Platform {}
  }
}

export {};
```

---

## Related

- [abuse/rate-limits.md](./abuse/rate-limits.md) - Rate limiting patterns (Upstash sliding window)
- [error-handling.md](./error-handling.md) - Error handling patterns
- [auth.md](./auth.md) - Authentication implementation
- [api.md](./api.md) - API route patterns
