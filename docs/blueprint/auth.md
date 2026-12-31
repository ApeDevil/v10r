# Authentication Architecture

**Passwordless** session-based authentication using Better Auth with Drizzle ORM.

**Technology:** Session-based auth (library, not a service). See [stack/auth/](../stack/auth/README.md) for alternatives.

> **No passwords.** Users authenticate via magic link, OTP code (each its own email), OAuth, or **passkey**. This eliminates password-related security risks and simplifies the auth flow.

> **Passkeys** are the phishing-resistant first-factor credential; **TOTP**, which is not phishing-resistant, is a step-up factor for sensitive actions only. See [Passkeys & Step-Up TOTP](#passkeys--step-up-totp).

---

## Strategy

**Better Auth** for production-ready passwordless authentication.

| Component | Technology | Provider | Why |
|-----------|------------|----------|-----|
| Framework | Session auth | Better Auth | TypeScript-first, batteries-included |
| Primary auth | Magic link + OTP | Built-in plugins | No passwords to breach |
| Adapter | ORM integration | Drizzle | Native integration, auto-schema |
| Sessions | Database sessions | [Neon](../stack/vendors.md#neon) | Immediate revocation, no JWT complexity |
| 2FA | TOTP | Built-in | Layer on top of passwordless |
| OAuth | OAuth 2.0 | Built-in | 20+ providers supported |

### Why Passwordless

| Concern | Password-based | Passwordless |
|---------|----------------|--------------|
| Credential stuffing | Vulnerable | Immune |
| Weak passwords | Common problem | Non-issue |
| Password reuse | Major risk | Non-issue |
| Database breach impact | High (hashes leaked) | Low (no secrets) |
| User friction | Forgot password flow | Just request new link |
| Support burden | Password resets | Minimal |

### Why Better Auth

| Feature | Better Auth | DIY | Clerk |
|---------|-------------|-----|-------|
| Setup time | Minutes | Hours | Minutes |
| Magic link + OTP | Built-in plugins | Manual | Built-in |
| Drizzle adapter | Native | Manual | N/A |
| Cost | Free | Free | $25/mo after 10K |
| Vendor lock-in | None | None | High |

---

## Dependencies

```json
"better-auth": "1.7.28",
"@better-auth/passkey": "1.7.28"
```

> **Pinned exact, in lockstep.** `@better-auth/passkey` is a peer that must match `better-auth` version-for-version. `package.json` `overrides` also pins `@simplewebauthn/browser` + `@simplewebauthn/server` to `13.2.x`.

> See [development-environment.md](../foundation/development-environment.md) for installation workflow.

---

## Server Configuration

### Auth Instance

> **Important:** Better Auth has TWO separate plugins for passwordless auth:
> - `magicLink` — generates a clickable URL with 32-char token
> - `emailOTP` — generates an independent 6-digit code
>
> They are **independent plugins**. Each sends its own email: the magic-link email and the OTP email are separate sends.

> **Rate limiting is not configured here.** Better Auth's built-in `rateLimit` keeps its default (on in production, per-instance memory) as a second layer. Auth paths are limited first by an Upstash limiter in `hooks.server.ts` (`createLimiter('ratelimit:auth', ...)`). See [Rate Limiting](#rate-limiting).

```typescript
// src/lib/server/auth/index.ts
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { magicLink } from 'better-auth/plugins/magic-link';
import { emailOTP } from 'better-auth/plugins/email-otp';
import { db } from './db';
import { sendAuthEmail } from './send-auth-email';
import {
  SESSION_EXPIRES_IN,
  MAGIC_LINK_EXPIRES_IN,
  EMAIL_OTP_EXPIRES_IN,
} from './config';

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: 'pg' }),

  // NO emailAndPassword - we use magic link + OTP only
  emailAndPassword: {
    enabled: false,
  },

  plugins: [
    // Magic Link plugin - sends the clickable email link
    magicLink({
      sendMagicLink: async ({ email, url }) => {
        await sendAuthEmail({ to: email, magicLinkUrl: url });
      },
      expiresIn: MAGIC_LINK_EXPIRES_IN, // 300s (5 minutes)
    }),

    // Email OTP plugin - sends the 6-digit code in its own email
    emailOTP({
      otpLength: 6,
      expiresIn: EMAIL_OTP_EXPIRES_IN, // 300s (5 minutes)
      allowedAttempts: 3, // Lock out after 3 failed attempts per code
      sendVerificationOnSignUp: true,
      sendVerificationOTP: async ({ email, otp }) => {
        await sendAuthEmail({ to: email, otpCode: otp });
      },
    }),
  ],

  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_CLIENT_SECRET!,
    },
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    },
  },

  session: {
    expiresIn: SESSION_EXPIRES_IN, // 60*60*24*7 — 7 days
    updateAge: 60 * 60 * 24, // Update session every 24 hours
    cookieCache: {
      enabled: true,
      maxAge: 60 * 5, // 5 minutes - revalidate session from DB every 5 min
    },
  },
});

export type Auth = typeof auth;
```

> **The cookie cache only works if its cookie is forwarded.** `sessionPopulate` calls
> `getSession` through `readRequestSession` (`#lib/server/auth/session.adapter.ts`), which asks
> for `returnHeaders: true` and copies every `Set-Cookie` onto `event.cookies`. A bare
> `auth.api.getSession()` discards the refreshed `session_data` cookie (and the `updateAge`
> refresh of `session_token`), so every signed-in request after the first five minutes pays
> the Postgres session lookup again.

> **Security notes:**
> - `allowedAttempts: 3` — OTP codes are invalidated after 3 failed attempts (per-code lockout)
> - Magic link and OTP are **cryptographically independent** — compromising one doesn't reveal the other
> - Expiries live in `config.ts`: `MAGIC_LINK_EXPIRES_IN` / `EMAIL_OTP_EXPIRES_IN` (300s each), `SESSION_EXPIRES_IN` (7 days)

### Auth Email Template

`src/lib/server/auth/send-auth-email.ts` sends through Resend's HTTP API and throws when
`RESEND_API_KEY` is unset or Resend refuses: a link request then answers 500, but a code request
still answers success, because Better Auth only logs the error. `RESEND_FROM_EMAIL` is the sender.
One template per message: magic link, code. Another provider replaces `sendAuthEmail`.

Tested against the real instance (`email-sign-in.pglite.test.ts`): a code or link signs in once,
expires, and a code dies after three wrong guesses; known and unknown addresses get the same answer.

> **Email scanner note:** Some enterprise email systems (Microsoft Defender, etc.) prefetch URLs which can "consume" magic links before users click them. The OTP code provides a reliable fallback. See [GitHub #5550](https://github.com/better-auth/better-auth/issues/5550).

### SvelteKit Hook

> **Important:** Always add rate limiting BEFORE auth handlers. Auth operations are expensive (database lookups). See [middleware.md](./middleware.md#full-example) for the complete hook sequence with rate limiting, CORS, CSRF, and security headers.

```typescript
// src/hooks.server.ts
import { sequence } from '@sveltejs/kit/hooks';
import { auth } from '#lib/server/auth/index.ts';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { building } from '$app/env';
import { authLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';

// Rate limiting (BEFORE auth - block brute force early)
const rateLimitHandle = async ({ event, resolve }) => {
  if (event.url.pathname.startsWith('/api/auth')) {
    const { success, reset } = await authLimiter.limit(event.getClientAddress());
    if (!success) return rateLimitResponse(reset);
  }
  return resolve(event);
};

// Better Auth handler
const authHandle = async ({ event, resolve }) => {
  return svelteKitHandler({ event, resolve, auth, building });
};

// Populate event.locals with session (optional but recommended)
const sessionHandle = async ({ event, resolve }) => {
  const session = await auth.api.getSession({ headers: event.request.headers });
  event.locals.user = session?.user ?? null;
  event.locals.session = session?.session ?? null;
  return resolve(event);
};

// Order: Rate limit FIRST, then auth
export const handle = sequence(rateLimitHandle, authHandle, sessionHandle);
```

**Why `sequence`?** SvelteKit only allows one `handle` export. Use `sequence` from `@sveltejs/kit/hooks` to compose multiple handlers (auth, CORS, logging, etc.).

### Loaded on first use

The example above imports `auth` statically for readability. The real `src/hooks.server.ts` does not: Better Auth is about 400 modules and its OAuth provider runs one database statement (the resource seed) when it is built, so a static import cost every new function instance about 0.8 s of CPU and a database wake-up, even for visitors who never sign in (#377).

`loadAuthentication()` is one memoised dynamic `import()` of `src/request-authentication.server.ts`, awaited only when the path starts with `/api/auth/` or the request carries a cookie in the shape Better Auth signs. Routes that need `auth` import it themselves. Concurrent first requests share the import; a failed one is retried. On Vercel a missing auth secret therefore fails the first authentication request, not the instance start.

Gates: `src/lib/authentication-on-first-use.gate.test.ts` (no static import from the hooks, public layouts or beacons) and `cost:crawl` (an instance start makes zero database calls).

---

## Client Configuration

### Auth Client

```typescript
// src/lib/auth-client.ts
import { createAuthClient } from 'better-auth/svelte';
import {
  magicLinkClient,
  emailOTPClient,
  twoFactorClient,
  passkeyClient,
} from 'better-auth/client/plugins';

export const authClient = createAuthClient({
  // SSR-safe: no window during server render
  baseURL: typeof window !== 'undefined' ? window.location.origin : '',
  // No adminClient(): the server-side admin() plugin is deliberately not enabled.
  // Admin authority is the ADMIN_USER_ID env list — see blueprint/security/topology.md.
  plugins: [
    magicLinkClient(),
    emailOTPClient(),
    twoFactorClient(),
    passkeyClient(),
  ],
});

// Export typed helpers
export const {
  signIn,
  signOut,
  useSession,
  emailOtp,  // Sends the code; signIn.emailOtp() verifies it
} = authClient;
```

### Session Access Pattern

**Primary pattern:** Access session via `event.locals` (populated in hooks) and page data.

```typescript
// src/routes/[[locale=locale]]/account/+layout.server.ts
export async function load({ locals }) {
  return {
    user: locals.user,
    session: locals.session,
  };
}
```

```svelte
<!-- src/routes/[[locale=locale]]/account/+layout.svelte -->
<script>
  import { page } from '$app/state';

  const user = $derived(page.data.user);
  const isAuthenticated = $derived(!!page.data.user);
</script>

{#if isAuthenticated}
  <p>Welcome, {user.name}!</p>
{/if}
```

**Why not module-level `useSession()`?** Module-level state is shared across SSR requests, creating a security risk where User A's session could leak to User B. The `event.locals` pattern is request-scoped and SSR-safe. See [state.md](./state.md#better-auth-session-state) for details.

### The `publicUser()` projector

Never return raw `locals.user` from a `load`. Better Auth's user object carries fields that should not cross the server→client boundary. `publicUser()` (`#lib/server/auth/public-user.ts`) is the **canonical client-safe shape**:

```typescript
publicUser(locals.user) // → { id, email, name, image, emailVerified } | null
```

Account, dashboard, and root-layout loads project through it. A repo-wide leak-gate test forbids any `load` from returning `locals.user` directly — the projector is the only sanctioned path. One definition of "what the client may see about a user", enforced, not left to each load.

---

## Database Schema

Better Auth auto-generates tables. Run CLI to create migrations:

```bash
bunx @better-auth/cli generate
bunx drizzle-kit migrate
```

### Generated Tables

```typescript
// Better Auth creates these tables automatically:
// - user (id, email, emailVerified, name, image, createdAt, updatedAt)
// - session (id, userId, token, expiresAt, ipAddress, userAgent)
// - account (id, userId, providerId, providerUserId, accessToken, refreshToken)
// - verification (id, identifier, value, expiresAt)
```

### Extending the Schema

```typescript
// src/lib/server/db/schema/auth/_better-auth.ts
import { pgTable, text, timestamp, boolean } from 'drizzle-orm/pg-core';

// Better Auth's user table (reference only - generated by CLI)
export const user = pgTable('user', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  name: text('name'),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Your custom user fields (separate table)
export const userProfile = pgTable('user_profile', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  bio: text('bio'),
  website: text('website'),
  timezone: text('timezone').default('UTC'),
});
```

---

## Authentication Flows

> **Passwordless only.** No passwords in the system. Users authenticate via:
> 1. **Magic link** — Click link in email, instant sign in
> 2. **OTP code** — Enter 6-digit code from email
> 3. **OAuth** — Google, GitHub, Discord, Telegram
>
> The login page leads with Google, GitHub, Discord, Telegram and passkey, which send no email. Discord and Telegram appear only when their credentials are set ([Accounts without an email address](#accounts-without-an-email-address)). "Use email instead" opens the code; the magic link stays available to other clients of the library.

### Email Entry (Step 1)

```svelte
<!-- src/routes/[[locale=locale]]/auth/login/+page.svelte -->
<script lang="ts">
  import { authClient, signIn } from '#lib/auth-client.ts';
  import { goto } from '$app/navigation';

  let email = $state('');
  let loading = $state(false);
  let error = $state('');

  async function handleSubmit() {
    loading = true;
    error = '';

    const result = await authClient.signIn.magicLink({
      email,
      callbackURL: '/account/overview',
    });

    if (result.error) {
      error = result.error.message;
      loading = false;
      return;
    }

    // Redirect to verification page
    goto(`/auth/verify?email=${encodeURIComponent(email)}`);
  }

  async function handleOAuth(provider: 'github' | 'google') {
    await signIn.social({ provider });
  }
</script>

<form onsubmit={handleSubmit}>
  <h1>Sign in</h1>

  <div class="form-field">
    <label for="email">Email</label>
    <input
      id="email"
      type="email"
      bind:value={email}
      placeholder="you@example.com"
      required
    />
  </div>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}

  <button type="submit" disabled={loading}>
    {loading ? 'Sending...' : 'Continue with Email'}
  </button>
</form>

<div class="divider">or</div>

<div class="oauth-buttons">
  <button type="button" onclick={() => handleOAuth('github')}>
    Continue with GitHub
  </button>
  <button type="button" onclick={() => handleOAuth('google')}>
    Continue with Google
  </button>
</div>
```

### OTP Verification (Step 2)

> **Important:** a code signs in with `signIn.emailOtp()`, NOT `signIn.magicLink()`.
> Magic links and OTPs are **cryptographically independent** — different tokens, different verification methods.

```svelte
<!-- src/routes/[[locale=locale]]/auth/verify/+page.svelte -->
<script lang="ts">
  import { authClient } from '#lib/auth-client.ts';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';

  const email = $derived(page.url.searchParams.get('email') ?? '');

  let code = $state('');
  let loading = $state(false);
  let error = $state('');
  let attemptsRemaining = $state(3);
  let resendCooldown = $state(0);

  async function handleVerify() {
    loading = true;
    error = '';

    const result = await authClient.signIn.emailOtp({
      email,
      otp: code,
    });

    if (result.error) {
      attemptsRemaining--;
      if (attemptsRemaining <= 0) {
        error = 'Too many failed attempts. Please request a new code.';
      } else {
        error = `Invalid code. ${attemptsRemaining} attempts remaining.`;
      }
      loading = false;
      return;
    }

    goto('/account/overview');
  }

  async function handleResend() {
    resendCooldown = 60;
    attemptsRemaining = 3; // Reset attempts on new code
    const interval = setInterval(() => {
      resendCooldown--;
      if (resendCooldown <= 0) clearInterval(interval);
    }, 1000);

    // Request new magic link (which also triggers new OTP)
    await authClient.signIn.magicLink({
      email,
      callbackURL: '/account/overview',
    });
  }

  // Auto-submit when 6 digits entered
  $effect(() => {
    if (code.length === 6 && !loading) {
      handleVerify();
    }
  });
</script>

<div class="verify-page">
  <h1>Check your email</h1>
  <p>We sent a sign-in link to <strong>{email}</strong></p>

  <p class="hint">Click the link in your email, or enter the 6-digit code below:</p>

  <form onsubmit={handleVerify}>
    <div class="otp-input">
      <input
        type="text"
        inputmode="numeric"
        pattern="[0-9]*"
        maxlength="6"
        bind:value={code}
        placeholder="000000"
        autocomplete="one-time-code"
      />
    </div>

    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}

    <button type="submit" disabled={loading || code.length !== 6 || attemptsRemaining <= 0}>
      {loading ? 'Verifying...' : 'Verify'}
    </button>
  </form>

  <p class="resend">
    Didn't receive it?
    {#if resendCooldown > 0}
      <span>Resend in {resendCooldown}s</span>
    {:else}
      <button type="button" onclick={handleResend}>Resend email</button>
    {/if}
  </p>
</div>
```

> **Security notes:**
> - `attemptsRemaining` tracks client-side attempts (UX feedback only)
> - Server-side `allowedAttempts: 3` in emailOTP config enforces the real limit
> - After 3 failed attempts, the OTP is invalidated — user must request a new code

### Sign Out

The user menu (`#lib/components/shell/AccountMenu.svelte`) is the one interactive door. It does
not call the auth client directly:

1. **Drain** — `#lib/state/unsaved-work.ts` loads every unsaved-work source on demand and
   gives pending saves up to `DRAIN_TIMEOUT_MS` to land. The server answers sign-out with
   `Clear-Site-Data: "cache", "cookies", "storage"`, which erases the spreadsheet drafts kept
   in localStorage, so they must be delivered first.
2. **Confirm** — the sign-out `ConfirmDialog` names whatever is still unsaved ("Discard and
   sign out"); cancelling keeps the user signed in with their work. A count that grew
   between dialog and click re-asks (`signOutVerdict`).
3. **Sign out** — `#lib/pwa/sign-out.ts` `signOutAndFlush(work)` drops this device's push
   subscription, signs out, and only on success erases that user's draft slots
   (shared-device hygiene where a browser ignores the header) and flushes SW caches.

Forced exits — a revoked session (a protected page's guard → `/auth/login`) or an
expired one — send no sign-out request: no `Clear-Site-Data`, nothing discarded. The drafts
stay under the user's key and the spreadsheet offers them for recovery after the same user
signs in again.

---

## Capability Grants

Role-based authorization (`user.role === 'author'`) was replaced by a capability-grant system. Roles no longer encode permissions; grants do.

### Tables

**`auth.grant`** — polymorphic, audited capabilities.

| Column | Notes |
|--------|-------|
| `user_id` | FK → `auth.user(id)` CASCADE |
| `kind` | Capability string. v1: `'blog-author'` |
| `granted_by` | Grantor: nullable FK → `auth.user(id)` RESTRICT, with `granted_by_attribution` (`known` · `erased` · `unknown`; actor attribution, `schema/auth/actor-attribution.ts`). Erasure sets it NULL + `erased`; it is never reassigned |
| `granted_at` | When granted |
| `revoked_at` | nullable. Partial UNIQUE: `(user_id, kind) WHERE revoked_at IS NULL` enforces at-most-one active grant per kind |
| `revoked_by` | Administrator: nullable FK RESTRICT, with `revoked_by_attribution` (NULL while the grant is active) |
| `notified_at` | nullable. NULL until the grant notification Toast was shown on a real `/showcases/desk` visit; stamped by the client's acknowledgement (`POST /api/grant-notifications/acknowledge`) |

**`auth.grant_request`** — user-initiated access requests.

| Column | Notes |
|--------|-------|
| `user_id` | FK → `auth.user(id)` CASCADE |
| `kind` | Same kind space as `auth.grant` |
| `status` | `pending` \| `approved` \| `denied` \| `expired` |
| `message` | Optional note from requester |
| `requested_at` | |
| `resolved_at` | nullable |
| `resolved_by` | Administrator: nullable FK RESTRICT, with `resolved_by_attribution` (NULL while pending; `system` exactly for `expired`) |

Partial UNIQUE on `(user_id, kind) WHERE status = 'pending'` — one pending request per kind. A pending request older than 14 days cannot be approved, denied or cancelled; the daily `grant-request-expiry` job, or the user's next request, records it as `expired` with attribution `system` (CHECK `auth_grant_request_resolution`).

### Domain Modules

```
#lib/server/auth/
  grants.ts           — grantCapability, revokeCapability, hasGrant,
                        listActiveGrantKinds, listPendingGrantNotifications,
                        acknowledgeGrantNotifications
  grant-requests.ts   — createGrantRequest, approveRequest, denyRequest, expireOldRequests
```

### Per-Request Populate

`hooks.server.ts` `sessionPopulate` sets `event.locals.grants: GrantKind[]` (single PK-indexed query) only where something reads it: `readsGrants()` in `#lib/server/http/guards.ts` admits `/api/blog/*`, the home of every `guardApiBlogAuthor` caller. Everywhere else the array is empty — the desk layout asks `hasGrant()` directly — and `guards.test.ts` fails if a grant reader appears outside the predicate. `App.Locals` has a `grants: GrantKind[]` field.

On grant/revoke: the mutation deletes all sessions for the affected user. Next sign-in re-populates grants. The decision, the right, the audit rows and that deletion share one transaction.

### Guards

| Guard | Check |
|-------|-------|
| `guardApiBlogAuthor(locals)` | `locals.grants` includes `blog-author`, or admin; returns 401/403 JSON |
| `guardApiAdmin(locals)` | admin env check; returns 401/403 JSON |

Admin (env-pinned via `ADMIN_USER_ID`, a comma-separated list of admin user ids — multiple admins) always passes all capability checks.

### Admin Gate: 404, Not 403

`requireAdmin` answers a generic 404 to non-admins — never 403. `guardApiAdmin`, the JSON API guard, answers 401/403. A 403 confirms "this route exists, you're just not allowed"; an admin-only surface must not make that admission to an unauthenticated or under-privileged caller, so denied is made indistinguishable from absent:

```typescript
// src/lib/server/http/guards.ts (excerpt)
export function requireAdmin(locals: App.Locals, returnTo?: string) {
  const { user, session } = requireAuth(locals, returnTo);
  if (!isAdmin(user)) error(404, 'Not Found'); // 404, NOT 403
  return { user, session };
}
```

Capability guards (`guardApiBlogAuthor`) return a normal 403 — the 404 disguise is reserved for admin pages, where even acknowledging the surface exists is the leak. A layout `load` runs before neither an endpoint nor a form action: guard each one (`authz-coverage.gate.test.ts`). See [Live showcase](/showcases/auth/authz).

A guard answers for the moment it runs. A revocation that commits after it does not stop the write. `writeWhileGranted` (`#lib/server/granted-write.ts`) does: it locks the grant with `FOR SHARE` in the write's own transaction. It covers rights stored in `auth.grant`, not administrators. No route uses it yet.

### Audit Log: No Foreign Key by Design

`admin.audit_log` intentionally has no foreign key on `actor_id`, plus a denormalized `actor_email`:

- **No FK** — the trail must outlive the actor. A normal `onDelete: 'cascade'` FK would erase an admin's audit history the moment their own account is deleted; omitting the FK keeps the log append-only in practice, not just in the code path.
- **Denormalized `actor_email`** — the log reads without a join, so entries stay legible even after the source `auth.user` row is gone.

The module also exposes no update/delete function — see [gdpr.md](../stack/capabilities/gdpr.md#what-the-admin-can-do) for the full admin-guarantees table this belongs to. See [Live showcase](/showcases/auth/users).

### API Endpoints

```
POST   /api/grant-requests          — create request (self-service, 1/24h rate limit)
GET    /api/grant-requests          — check own pending request
DELETE /api/grant-requests          — cancel own request

GET    /api/admin/grant-requests          — list all pending (admin)
POST   /api/admin/grant-requests/[id]/approve  — approve
POST   /api/admin/grant-requests/[id]/deny     — deny

GET    /api/admin/users/[id]/grants         — list active grants for user
PUT    /api/admin/users/[id]/grants/[kind]  — grant capability
DELETE /api/admin/users/[id]/grants/[kind]  — revoke capability
```

> **Namespace gotcha:** The `/api/auth/*` prefix is owned by Better Auth's catch-all handler (`svelteKitHandler`). Any routes you place under `/api/auth/` will 404 — Better Auth intercepts them before SvelteKit routes them. Grant-request endpoints live at `/api/grant-requests` (not `/api/auth/grant-requests`) for this reason. See [stack/auth/better-auth.md](../stack/auth/better-auth.md) for details.

---

## External Applications (OAuth Provider)

Velociraptor is also an OAuth 2.1 **authorization server** for external applications, such
as MCP hosts, that act on a signed-in user's behalf. It uses `@better-auth/oauth-provider`,
`@better-auth/cimd` and `jwt()` in the same Better Auth instance. The decision, flow,
registration policy, revocation window and quotas are in
[architecture/mcp-authorization.md](./architecture/mcp-authorization.md). A user's
permission for one application is an **application authorization**, reviewed and revoked at
`/account/connections`. Sessions, grants and the sign-in flows above are untouched. The one
addition is that the login page carries an OAuth authorization request across sign-in as
`returnTo`.

## Route Protection

`requireAuth` and `requireAdmin` in `src/lib/server/http/guards.ts` redirect to sign-in with the return address and hand back the checked user. There is no client-side guard: the server refuses before anything renders.

```typescript
// the shape of src/routes/[[locale=locale]]/account/overview/+page.server.ts
import { requireAuth } from '#lib/server/http/guards.ts';

export function load(event) {
  const { user } = requireAuth(event.locals, event.url.pathname);
  return { user };
}
```

---

## Passkeys & Step-Up TOTP

Two factors with **different jobs**:

- **Passkey** — a first-factor sign-in credential. Phishing-resistant by WebAuthn design. User verification (biometric/PIN) is requested but not required (the plugin default, `preferred`), so a passkey sign-in is not proof of two factors.
- **TOTP** — a **step-up** factor only. It re-proves identity before a sensitive action. It is **never** a login challenge.

### Why no TOTP-at-login

Better Auth's `twoFactor` plugin gates **only credential sign-in** endpoints (`/sign-in/email|username|phone-number`). This app is passwordless — there are no credential sign-ins — so a TOTP login challenge would never fire. That is upstream design (1.6.3 broadened the gating; 1.6.4 reverted it). So passkeys carry the phishing-resistant-login role, and TOTP is repurposed as step-up.

`allowPasswordless: true` is what lets credential-less users enroll TOTP at all (upstream's `shouldRequirePassword` skips the password gate when no credential account exists).

> **Security ceiling, stated honestly.** Magic link and email OTP stay enabled as recovery, so **inbox control still equals account control**. Passkeys raise the floor (phishing-resistant primary path), not the ceiling.

### Server config

```typescript
// src/lib/server/auth/index.ts
twoFactor({
  issuer: TWO_FACTOR_ISSUER,
  allowPasswordless: true,        // credential-less users can enroll
  skipVerificationOnEnable: false,
}),
...(passkeysEnabled                // see below
  ? [passkey({ rpID, rpName: 'Velociraptor', origin })]
  : []),
```

`rpID` / `origin` derive from the site URL — `BETTER_AUTH_URL`, or `http://localhost:5173` when it is unset in `dev` (`auth/site-url.ts`).

> **Passkeys are disabled on Vercel previews** at the plugin level — endpoints 404, not just hidden UI. `*.vercel.app` is on the Public Suffix List, so a preview URL can never satisfy the production `rpID`. The exported `passkeysEnabled` flag (`env.VERCEL_ENV !== 'preview'`) also hides the UI in page loads.

### The hooks chokepoint

`authClient` calls hit Better Auth's plugin endpoints directly, so form actions can't carry the audit/notify/revoke duties. Two global `createAuthMiddleware` hooks in `auth/index.ts` are the single un-skippable seam:

**`hooks.before`** — gates step-up-sensitive operations server-side. `/two-factor/disable`, `/two-factor/generate-backup-codes`, `/two-factor/get-totp-uri` (it returns the TOTP secret), passkey registration, `/two-factor/enable` and `/link-social` need a fresh proof (substitutes for the upstream password gate, which we don't have — open bug [#9248](https://github.com/better-auth/better-auth/issues/9248)).

**`hooks.after`** — branches on `ctx.path` to fire factor-change side effects:

| Endpoint | Side effect |
|----------|-------------|
| `/passkey/verify-registration` | `onFactorChanged('passkey.added')` |
| `/passkey/update-passkey` | `'passkey.renamed'` (audit only) |
| `/passkey/verify-authentication` | fire-and-forget `lastUsedAt` stamp |
| `/two-factor/enable` | `'2fa.enabled'` |
| `/two-factor/disable` | `'2fa.disabled'` + revoke sibling sessions |
| `/two-factor/generate-backup-codes` | `'2fa.backup_codes_regenerated'` |
| `/two-factor/verify-totp`, `/verify-backup-code` | `stampStepUp(sessionId)` |
| Any of these paths after it | `recordAuthentication(path, sessionId, created)`: a sign-in proof for a session an interactive sign-in just created (`/callback/:id`, `/sign-in/social`, `/magic-link/verify`, `/sign-in/email-otp`, `/passkey/verify-authentication`, the second-factor paths) |

> **No `/passkey/add-passkey`.** Registration = `GET /passkey/generate-register-options` then `POST /passkey/verify-registration`. The client `addPasskey()` wraps both.

### Step-up freshness gate

`auth/step-up.ts` — framework-free, **never imports the auth instance** (cycle: `auth/index.ts` imports from here).

| Function | Purpose |
|----------|---------|
| `stampStepUp(sessionId)` | Set Redis `stepup:session:<sessionId>` for `STEPUP_TTL` (600s). |
| `recordAuthentication(path, sessionId, created)` | Stamp what an auth endpoint proved about that session: `stepup:` after a second factor, `signin:session:<sessionId>` when an interactive sign-in created it. |
| `isStepUpFresh(sessionId)` | True if that session's step-up key exists. |
| `isSessionProvenWithoutEmail(sessionId)` | True if that session was signed in by passkey, provider or recovery code, or verified a second factor, within the window. |
| `isSessionFreshlyAuthenticated(sessionId)` | True if that session verified a second factor or was signed in interactively within the window; never passes without a proof, not even in dev. Gates admin approval of a device sign-in ([security/device-sign-in.md](./security/device-sign-in.md)). |
| `requireStepUp(user, sessionId)` | Passes for users without TOTP; else requires a fresh stamp on this session. |

Proofs are bound to the session that made them: a verification on the phone never vouches for the laptop, and a session issued by a device sign-in starts with none.

The gate reads Redis, **not** the session — freshness must never ride the 300s session `cookieCache`. Every stamp is also kept in process memory with the same expiry; when Redis is unconfigured or unavailable the gate reads that copy, so a stamp still only exists after a real verification. A request on another instance is asked to re-verify (the safe direction). Dev without Redis passes with a warning.

### An authenticator code works once

RFC 6238 §5.2 forbids accepting a code twice. Better Auth keeps no record of used codes: it accepts one again for as long as its window lasts, up to 90 seconds. `auth/single-use-totp.ts` adds the record as a plugin hook on `/two-factor/verify-totp`: it reserves the code for that account in `auth.verification` before the library checks it, and gives it back only when the library answers `INVALID_CODE`. A reused code gets the same `INVALID_CODE`, on every session and instance; the person waits for the next code or uses a backup code. A reservation that cannot be stored refuses the verification.

Remove the plugin once the installed Better Auth passes `single-use-totp.pglite.test.ts` without it.

### Factor-change side effects

`auth/factor-changes.ts` — `onFactorChanged()` composes three legs:

1. **Audit** — `recordAuditEvent` with dot-namespaced actions (`passkey.added/removed/renamed`, `2fa.enabled/disabled/backup_codes_regenerated`, `recovery_codes.created`, `recovery_code.used`, `provider.linked/unlinked`; `targetType: 'auth.user'`). **Must land.**
2. **Sibling-session revocation** — hard-deletes the user's *other* sessions (keeps the current token; mirrors the `grants.ts` pattern). Degrades with logging.
3. **Security notice** — `sendNotification({ type: 'security' })`: in the app, email and every linked channel, without a link. Rename and backup-code rotation are audit-only. Degrades with logging.

No outage of a channel can block a security event from being recorded, and none stops another channel.

### Enrollment & management UI

Route `/account/security` (a Card link from `/account`):

- **Passkeys** — list / add / rename, **client-call-driven + `refreshAll`**, not Superforms. Deliberate: matches the login/verify client-call precedent (the WebAuthn ceremony is a browser API call, not a form post).
- **TOTP enroll** — `enable()` → `totpURI` + backup codes shown **once** → QR via `POST /api/account/two-factor/qr` (server-rendered with the existing `qrSvg()`) → `verifyTotp` confirm → `getSession({ disableCookieCache: true })` → `refreshAll`.

> **`enable()` is not idempotent** — re-calling rotates the secret until the first code is verified, then it is refused. The UI locks the button to prevent an accidental re-roll.

- **Recovery codes, linked providers, removals** — form actions; only they protect the last way in, so `/unlink-account` and `/passkey/delete-passkey` are disabled. Rules: [account recovery](./security/account-recovery.md).

A dismissable **enrollment nudge** (sessionStorage, shown when the user has 0 passkeys) lives on the dashboard. In-flow prompts vastly outperform settings-only adoption.

### Step-up dialog

Composite `#lib/components/composites/step-up-dialog`: TOTP-or-backup-code entry. Account-area actions (`revokeSession` on /account/security, `deleteAccount` on /account/settings) return `fail(403, { stepUpRequired })` when the user is enrolled and stale → the dialog opens → the form resubmits after a fresh verification.

### Login surface

- Passkey sign-in button.
- **Conditional-UI autofill**: `autocomplete="username webauthn"` + an `isConditionalMediationAvailable()` check when the email field opens. A user-cancel (`NotAllowedError`) is treated as a silent dismiss.

### Login DTO projection

`db/user/queries.ts` adds `listPasskeyDtos` (projects **out** `publicKey` / `credentialID` / `counter` / raw `aaguid`; resolves `aaguid` → a human label via `getAuthenticatorName` from `@better-auth/passkey`) and `countPasskeys`; `touchPasskeyLastUsed` is in `db/user/mutations.ts`.

---

## Step-Up Rate Limiting

A **per-account** limiter (5 per 300s, Redis key `ratelimit:2fa:verify`) guards `/two-factor/verify-totp`, `/verify-backup-code`, and `/verify-otp`, keyed by `session.user.id ?? clientIp`. A Redis answer slower than one second refuses the attempt (`onTimeout: 'closed'`). The 5-per-300s bound is global only through Redis: when Redis is unavailable the limiter counts in process memory, so the bound holds per instance and an attacker whose attempts spread over N instances gets up to N × 5. That is the accepted cost of keeping second-factor verification available during an outage, not the guarantee.

The session is resolved **inline in `authHandler`** because `sessionPopulate` runs *after* it and `/api/auth/*` terminates inside `authHandler` (Better Auth's catch-all never reaches `sessionPopulate`).

`'/api/auth/two-factor/send-otp'` is added to `AUTH_CAPTCHA_GATED_PATHS` (it triggers an email send). See [abuse/rate-limits.md](./abuse/rate-limits.md).

---

## Security

### Built-in Protections

| Feature | Status |
|---------|--------|
| CSRF protection | Forms only (see warning below) |
| Session fixation | Handled |
| Secure cookies | `advanced.useSecureCookies = NODE_ENV === 'production'` (set explicitly, not inferred from the baseURL scheme) |
| Magic link expiry | 5 minutes (`MAGIC_LINK_EXPIRES_IN`) |
| Rate limiting | Upstash limiter in hooks (see below) |
| Session revocation | Manual sibling-session purge (see below) |

> **CSRF Warning**: SvelteKit's built-in CSRF protection only covers form submissions (`application/x-www-form-urlencoded`, `multipart/form-data`, `text/plain`). **JSON API endpoints are NOT protected.** For any `+server.ts` endpoints that accept `application/json` and mutate data, you must implement one of:
>
> 1. **Custom header check** (simplest):
>    ```typescript
>    // In +server.ts
>    if (!request.headers.get('x-requested-with')) {
>      return Response.json({ error: 'Missing CSRF header' }, { status: 403 });
>    }
>    ```
>    Client must send: `fetch(url, { headers: { 'x-requested-with': 'fetch' } })`
>
> 2. **Double Submit Cookie** - generate token in hook, validate in endpoint
> 3. **Use form actions instead** - covered by SvelteKit's automatic protection

### Rate Limiting

Auth paths are limited by an Upstash limiter wired in `hooks.server.ts`; Better Auth's own per-instance limiter stays on in production behind it.

- `authRatelimit = createLimiter('ratelimit:auth', RATE_LIMIT_MAX, RATE_LIMIT_WINDOW)` — 5 per 60s (`createLimiter` from `#lib/server/http/rate-limit.ts`). Credential checks and email sends (passkey verification, codes, links, sign-in) draw from it.
- `authRateLimitBucket(path)` (`auth/auth-rate-limit.ts`) picks the bucket per path: `oauth-machine` (token, register, revoke, jwks — shared host egress), `oauth-callback`, `sign-in-ceremony` (OAuth authorize navigation and the passkey challenges, for a sign-in and for a new passkey, 30 per 60s) and the strict `auth` default. The ceremony split exists because one MCP connect plus one passkey sign-in spent the whole strict budget before the verification ran (2026-11-27).
- The hook calls the chosen limiter with the normalized client IP on `/api/auth/*` before Better Auth runs.
- `event.locals.clientIp` is stamped once in `securityHeaders` from `event.getClientAddress()` — downstream code reads it, never the attacker-mutable forwarded-for chain.
- Better Auth's `advanced.ipAddress.ipAddressHeaders` is pinned to `['x-client-ip']`, so any IP Better Auth records comes from that single trusted stamp.

```typescript
// src/hooks.server.ts
const authRatelimit = createLimiter('ratelimit:auth', RATE_LIMIT_MAX, RATE_LIMIT_WINDOW);

const authHandler: Handle = async ({ event, resolve }) => {
  if (event.url.pathname.startsWith('/api/auth/') && event.locals.clientIp) {
    const { success, reset } = await authRatelimit.limit(event.locals.clientIp);
    if (!success) return rateLimitResponse(reset);
  }
  return svelteKitHandler({ event, resolve, auth, building });
};
```

**For additional protection** - see [abuse/rate-limits.md](./abuse/rate-limits.md) for per-email and per-IP limiters on magic-link and OTP send paths.

### Session Revocation

There is no `revokeOtherSessions` config flag. Sibling-session revocation is manual:

- The `revokeSiblings` leg of `onFactorChanged` (`auth/factor-changes.ts`) hard-deletes the user's *other* sessions on a factor change (keeps the current token).
- The grant mutation path purges all sessions for the affected user so grants re-populate on next sign-in.
- The row is the authority; the Redis epoch only saves reading it (`auth/revocation.ts`). While Redis fails, and for five minutes after, each signed-in request reads the row once. `/api/auth/*` never uses the cached session.
- Remaining window: if the epoch write fails, an instance that never saw Redis fail honours the cookie cache for up to five minutes.


### Session Cleanup (Required)

> **Important**: Better Auth does NOT automatically clean up expired sessions. Without cleanup, your session table will grow indefinitely.

**Create a cleanup job:**

```typescript
// src/lib/server/jobs/session-cleanup.ts
import { db } from '#lib/server/db/index.ts';
import { session } from '#lib/server/db/schema/index.ts';
import { lt } from 'drizzle-orm';

export async function cleanupExpiredSessions() {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 1); // 24h grace period

  const result = await db
    .delete(session)
    .where(lt(session.expiresAt, cutoff))
    .returning({ id: session.id });

  return { deleted: result.length };
}
```

**Create a cron endpoint:**

> **Security:** Use timing-safe comparison for cron secrets to prevent timing attacks.

```typescript
// Illustrative — shipped as the `session-cleanup` job in src/lib/server/jobs/index.ts, served by /api/cron/[job]
import { error } from '@sveltejs/kit';
import { timingSafeEqual } from 'crypto';
import { CRON_SECRET } from '$app/env/private'; // declared in src/env.ts
import { cleanupExpiredSessions } from '#lib/server/jobs/session-cleanup.ts';

function verifyCronSecret(authHeader: string | null): boolean {
  if (!authHeader || !CRON_SECRET) {
    return false;
  }

  const expected = `Bearer ${CRON_SECRET}`;

  // Length check first
  if (authHeader.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(Buffer.from(authHeader), Buffer.from(expected));
}

export async function GET({ request }) {
  const auth = request.headers.get('authorization');

  if (!verifyCronSecret(auth)) {
    error(401, 'Unauthorized');
  }

  const result = await cleanupExpiredSessions();
  return Response.json({ success: true, ...result });
}
```

**Schedule in `vercel.json`:**

```json
{
  "crons": [{
    "path": "/api/cron/session-cleanup",
    "schedule": "0 2 * * *"
  }]
}
```

---

## File Structure

```
src/
├── lib/
│   ├── server/
│   │   ├── auth/
│   │   │   ├── index.ts          # Better Auth instance + before/after hooks (construction site)
│   │   │   ├── grants.ts         # Capability grant/revoke/query
│   │   │   ├── grant-requests.ts # Request lifecycle
│   │   │   ├── step-up.ts        # Redis step-up freshness gate + twoFactorVerifyLimitKey (no auth import)
│   │   │   ├── factor-changes.ts # Audit + revoke + notify chokepoint
│   │   │   ├── ways-in.ts        # Which proof a change needs, last way in
│   │   │   ├── public-user.ts    # publicUser() — client-safe {id,email,name,image,emailVerified}
│   │   │   └── send-auth-email.ts # Magic-link / OTP templates
│   │   └── db/user/queries.ts    # listPasskeyDtos, countPasskeys
│   ├── components/composites/step-up-dialog/  # TOTP / backup-code re-verify
│   └── auth-client.ts            # twoFactorClient() + passkeyClient()
├── routes/
│   ├── [[locale]]/
│   │   ├── auth/
│   │   │   ├── login/+page.svelte   # OAuth + passkey buttons, email entry on request + conditional-UI
│   │   │   └── verify/+page.svelte  # OTP verification
│   │   └── app/account/security/    # Passkey + TOTP enrollment
│   └── api/account/two-factor/qr/+server.ts  # Server-rendered TOTP QR (qrSvg)
└── hooks.server.ts               # Auth handler + per-account 2FA verify limiter + session/grants populate
```

---

## Accounts without an email address

Telegram never gives an address, and Discord gives one only if the person has it there. An address
Discord has not verified is dropped, because it may belong to somebody else.

- The account gets a random **placeholder address** under `no-address.invalid`, a reserved domain
  that no mail server can have. It stays unverified. Being random, it matches no other account.
- The two functions that can send email refuse it, and Better Auth's endpoints refuse a request that
  names it. Pages print a name or "No email address" instead.
- After sign-up `/auth/keep-access` says that losing the provider means losing the account, and
  offers a passkey and recovery codes. It can be skipped; the security page and the overview keep
  reminding.
- An existing account is joined only by linking from inside it. Another account's address refuses the
  sign-in, and a username is never compared.

**Telegram** speaks OpenID Connect. Better Auth has no provider for it, so a small plugin adds one
from the library's own building blocks; no dependency was needed. It checks signature, issuer,
audience, expiry and nonce, asks only for `openid profile` and stores no Telegram token. The scope
that lets the bot write to the person is never requested: messages have their own consent in the
notification settings.

**Discord** uses the application that already links notification channels. Its redirect address
`/api/auth/callback/discord` must be registered there before the credentials reach a deployment.

---

## Environment Variables

```bash
# .env
BETTER_AUTH_SECRET=...                   # ≥32 chars (openssl rand -base64 32)
GITHUB_CLIENT_ID=your_github_client_id
GITHUB_CLIENT_SECRET=your_github_client_secret
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
DISCORD_CLIENT_ID=...                    # optional: without both, Discord is not offered
DISCORD_CLIENT_SECRET=...
TELEGRAM_CLIENT_ID=...                   # optional: without both, Telegram is not offered
TELEGRAM_CLIENT_SECRET=...
RESEND_API_KEY=...                       # magic links, codes, notices
RESEND_FROM_EMAIL=auth@yourdomain.com
```

`BETTER_AUTH_URL` is the canonical site URL (`src/lib/server/auth/site-url.ts`): Better Auth's
`baseURL` and trusted origin, the passkey `rpID`/`origin`, the Discord OAuth redirect URI and the
Web Push contact all derive from it. Unset in `dev` it is `http://localhost:5173`, so a local
`.env` omits it. Outside `dev` it is required — import throws without it — and is set on Vercel
to `https://www.v10r.dev`. It is never derived from the request (`Host` is client-chosen) nor
from `VERCEL_PROJECT_PRODUCTION_URL` (that names the shortest custom domain, the apex
`v10r.dev`, which only redirects to `www`).

---

## Summary

| What | How |
|------|-----|
| Auth framework | Better Auth |
| Primary auth | Magic link + OTP (passwordless) |
| Session storage | PostgreSQL via Drizzle |
| OAuth providers | Google, GitHub, Discord (built-in), Telegram (`telegram-sign-in.ts`) |
| Passkey | First-factor sign-in credential (phishing-resistant) |
| TOTP | Step-up factor for sensitive actions — never a login challenge |
| Step-up gate | Redis `stepup:session:<sessionId>`, 600s freshness, bound to one session, per-instance memory copy when Redis is down |
| Route protection | Per-route in `+page.server.ts` |
| Session access | `event.locals` → page data (SSR-safe) |

---

## Alternative: DIY Sessions

For learning or maximum control, see [The Copenhagen Book](https://thecopenhagenbook.com/) and use:

| Package | Purpose |
|---------|---------|
| `@oslojs/crypto` | SHA-256 hashing (for tokens) |
| `@oslojs/encoding` | Base32/Hex encoding |
| `arctic` | OAuth providers |

This approach requires implementing sessions, cookies, magic link flows, and OAuth manually.

---

## Related

- [../foundation/user-data.md](../foundation/user-data.md) - Data category definitions
- [db/README.md](./db/README.md) - Data layer overview
- [db/relational.md](./db/relational.md) - Schema including Better Auth tables
- [api.md](./api.md) - Protected API endpoints
- [pages.md](./pages.md) - Auth routes (`/auth/*`) and protected routes (`/account/*`)
- [security/cross-device-sign-in.md](./security/cross-device-sign-in.md) - Phone passkey sign-in and QR session transfer to a second device

---

## Sources

- [Better Auth Documentation](https://www.better-auth.com/)
- [Better Auth SvelteKit Integration](https://www.better-auth.com/docs/integrations/svelte-kit)
- [Better Auth Drizzle Adapter](https://www.better-auth.com/docs/adapters/drizzle)
- [The Copenhagen Book](https://thecopenhagenbook.com/)
- [SvelteKit Auth Docs](https://svelte.dev/docs/kit/auth)
