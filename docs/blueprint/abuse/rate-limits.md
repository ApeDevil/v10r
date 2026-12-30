# Rate Limits

Sliding-window rate limits backed by Upstash Redis. All limiters are created with the `createLimiter` factory from `#lib/server/http/rate-limit.ts` — no global hook limiter, no cookie secrets, no `sveltekit-rate-limiter`.

---

## `createLimiter` Factory

```typescript
import { createLimiter } from '#lib/server/http/rate-limit.ts';

const limiter = createLimiter(prefix, max, window);
// prefix — Redis key namespace (string)
// max    — requests allowed per window
// window — Duration string: '60 s', '1 h', etc.
```

Returns a `Limiter`: `limit(id)` → `{ success, reset }` takes a slot, `peek(id)` → `{ remaining, reset }` reads without taking one.

Every call is decided within one second: past it, the `onTimeout` policy answers.

**Redis-unavailable behavior:**

| Failure | Dev | Production |
|---------|-----|-----------|
| Redis missing at boot | Passthrough — rate limiting disabled, warning logged | **Local** — counted in process memory, error logged |
| Redis unavailable at runtime (rejects: quota spent, unreachable, client suspended) | Local | **Local** — same `max` per window, per instance |
| Redis slow (no answer in 1 s) | `onTimeout` policy: `'open'` (default) admits, `'closed'` refuses that request | same |

Upstash is an accelerator, never a dependency: losing it may cost precision, never availability. `onError` is `'local'` (default) or `'open'` (best-effort work off the response path, e.g. analytics confirm); there is no refuse-everyone option. The local fallback (`createLocalLimiter`) is a sliding log with the same `max` and window, bounded to `LOCAL_LIMITER_MAX_KEYS` keys, so it still caps every caller on an instance and cannot grow memory under a crawl. Its weakness is that each serverless instance counts on its own: a limiter's cap is **global** only through Redis; the fallback enforces it **per instance**, so a caller spread over N instances can get up to N × `max` per window. The pattern record (`rate-limiting`) therefore declares the key-value store conditional: required as soon as more than one instance serves and a cap must hold globally.

Why: on 2026-12-03 the free Upstash database hit its monthly bandwidth cap after a bot crawl, and the then fail-closed limiters refused every sign-in, cron run, analytics write and MCP call. The client in `cache/client.ts` now suspends itself after a provider failure (a refused write suspends writes only; an unreachable host, everything), so limiters fall back at once, without a network call or more spent quota.

Cron endpoints do not use Redis at all: `cron-guard.ts` puts a process-local bucket in front of the `CRON_SECRET` compare.

`@upstash/ratelimit` `slidingWindow` algorithm is used for all limiters.

---

## Active Limiters

| Limiter | Identifier | Limit | Window | Redis Prefix | Wired In |
|---------|-----------|-------|--------|--------------|----------|
| Per-email | sha256(normalized email) | 5 | 1 hour | `rl:abuse:email` | `authCaptchaGate` hook |
| Per-IP challenge | client IP | 30 | 60 s | `rl:captcha:challenge` | `GET /api/captcha/challenge` |
| Feedback (per-IP) | client IP (anonymous submitters) | 3 | 1 hour | `rl:feedback:submit` | feedback form action |
| Feedback (per-user) | user id (signed-in submitters, instead of the IP limit) | 10 | 24 hours | `rl:feedback:submit:user` | feedback form action |
| Comment write (per-user) | user ID | 5 | 1 min | `ratelimit:comment:user` | `POST /api/blog/posts/[id]/comments` |
| Comment write (per-user hourly) | user ID | 30 | 1 hour | `ratelimit:comment:user:hour` | same |
| Comment write (per-IP) | client IP | 20 | 1 hour | `ratelimit:comment:ip` | same |
| Comment write (per-post) | post ID | 60 | 1 min | `ratelimit:comment:post` | same |
| Tribe rating (per-user) | user ID | 10 | 1 min | `ratelimit:tribe:rating:user` | `PUT`, `DELETE /api/tribe/rating` |
| Tribe rating (per-IP) | client IP | 60 | 1 hour | `ratelimit:tribe:rating:ip` | same |
| Tribe critiques (per-IP) | client IP | 60 | 1 min | none: counted per instance | `GET /api/tribe/critiques` |
| Tribe post (per-user) | user ID | 5 | 1 min | `ratelimit:tribe:post` | `POST /api/tribe/posts` |
| Tribe post (per-user hourly) | user ID | 30 | 1 hour | `ratelimit:tribe:post:hour` | same |
| Tribe change (per-user) | user ID | 20 | 1 min | `ratelimit:tribe:change` | editing or deleting a post, joining, leaving |
| Tribe follow (per-user) | user ID | 20 | 1 min | `ratelimit:tribe:follow:user` | `PUT /api/tribe/follow` |
| Tribe report, appeal (per-user) | user ID | 10 each | 1 hour | `ratelimit:tribe:{report,appeal}` | `POST /api/tribe/{reports,appeals}` |
| Grant request (per-user) | user ID | 1 | 24 hours | `ratelimit:grant-request:user` | `POST /api/grant-requests` |
| Recovery code entry | client IP | 5 | 1 min | `rl:auth:recovery` | `/auth/recovery` form action |
| Change of a way in | user ID | 10 | 10 min | `rl:auth:way-in-change` | `/account/security` form actions, also used by `/auth/keep-access` |
| Admin grant actions | admin user ID | 30 | 1 min | `ratelimit:admin-grant` | `/api/admin/grant-requests/*`, `/api/admin/users/[id]/grants/*` |

---

## Per-Email Limiter (`#lib/server/abuse/rate-limit/per-email.ts`)

Closes the email-bombing vector: an attacker rotating IPs can still drain email quota and hammer one victim's inbox without a per-target limit. Keying on a sha256 hash of the normalized email closes this regardless of source IP.

```typescript
import { checkEmailRateLimit } from '#lib/server/abuse/index.ts';

const decision = await checkEmailRateLimit(email);
if (!decision.allowed) return decisionResponse(decision);
```

The hash is one-way — raw email is never stored in Redis.

**Constants (from `config.ts`):**

| Constant | Value |
|----------|-------|
| `PER_EMAIL_LIMIT_MAX` | `5` |
| `PER_EMAIL_LIMIT_WINDOW` | `'1 h'` |
| `PER_EMAIL_LIMIT_PREFIX` | `'rl:abuse:email'` |

---

## Auth Hook Wiring

The `authCaptchaGate` hook handler runs both captcha verification and per-email rate limiting before Better Auth processes:

- `POST /api/auth/sign-in/magic-link`
- `POST /api/auth/email-otp/send-verification-otp`
- `POST /api/auth/two-factor/send-otp` — body carries no email, so only the ALTCHA check applies here

Order: captcha first, per-email second. Either denial short-circuits the request.

The email is extracted from the request body via `request.clone().json()` so Better Auth can still consume the original body.

---

## `rateLimitResponse`

Standard 429 response builder. Used by endpoint handlers when a limiter returns `success: false`:

```typescript
import { rateLimitResponse } from '#lib/server/http/rate-limit.ts';

const { success, reset } = await limiter.limit(ip);
if (!success) return rateLimitResponse(reset);
```

Returns JSON `{ error: { code: 'rate_limited', message } }` with `Retry-After` header.

---

## Related

- [captcha.md](./captcha.md) — captcha layer wired in the same auth hook
- [Live showcase](/showcases/abuse/rate-limits)
