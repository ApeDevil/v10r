# Channel Connections

How users connect external notification channels (Telegram, Discord) to their account.

---

## Email Channel

Email is always connected via the user's account email. No connection flow needed.

| Aspect | Detail |
|--------|--------|
| **Connection** | Automatic (uses account email) |
| **Preferences** | Off until the user switches a type on, then one digest a day |
| **Disconnection** | Cannot disconnect: security notices always come here |

---

## Telegram Channel

### Connection Flow

```
User clicks "Connect Telegram"
         │
         ▼
┌────────────────────────┐
│ Generate unique token  │  ← 15 min expiry, cryptographically random
│ Store in DB            │
└──────────┬─────────────┘
           │
           ▼
┌────────────────────────┐
│ Return deep link:      │
│ t.me/Bot?start=TOKEN   │
└──────────┬─────────────┘
           │
           ▼
┌────────────────────────┐
│ User clicks link       │  ← Opens Telegram app (mobile/desktop)
│ Opens Telegram         │
└──────────┬─────────────┘
           │
           ▼
┌────────────────────────┐
│ User sends /start      │  ← Telegram sends webhook to our API
│ to bot                 │
└──────────┬─────────────┘
           │
           ▼
┌────────────────────────┐
│ Webhook handler:       │
│ 1. Validate token      │
│ 2. Mark token as used  │
│ 3. Store chat_id       │
│ 4. Send confirmation   │
└────────────────────────┘
```

### Deep Link Behavior

| Platform | Behavior |
|----------|----------|
| **Mobile (iOS/Android)** | Opens Telegram app directly |
| **Desktop** | Opens Telegram desktop or web |
| **In-app browsers** | May fail (TikTok, Facebook WebView) - warn users |

**Use `https://t.me/` format**, not `tg://` which doesn't work in browsers.

### Webhook Handler

The webhook receives Telegram `/start` commands. For outbound-only notification delivery, use raw `fetch()` to the Telegram Bot API — no framework needed:

```typescript
// Outbound notification delivery — zero dependencies
await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: 'HTML' })
});
```

For the webhook handler (inbound `/start` command processing), use grammY only if you need middleware, session state, or complex command routing. For simple token validation, raw request parsing is sufficient.

### Verification Token

| Property | Value |
|----------|-------|
| **Format** | 32-byte cryptographically random (Base64URL) |
| **Expiry** | 15 minutes |
| **One-time use** | Mark as used immediately on verification |
| **Rate limit** | 10 tokens per user per minute |

### Credential Storage

| Column | Content |
|--------|---------|
| `telegram_chat_id` | Required for sending messages |
| `telegram_username` | Optional, for display only |
| `is_active` | False if bot blocked |
| `linked_at` | Audit timestamp |

**No tokens stored** - Telegram uses chat_id only.

---

## Discord Channel

### OAuth2 Flow

```
User clicks "Connect Discord"
         │
         ▼
┌────────────────────────┐
│ Generate CSRF state    │  ← Store in HttpOnly cookie
│ Build OAuth URL        │
└──────────┬─────────────┘
           │
           ▼
┌────────────────────────┐
│ Redirect to Discord:   │
│ authorize?client_id=   │
│ &redirect_uri=         │
│ &scope=identify        │
│ &state=CSRF            │
└──────────┬─────────────┘
           │
           ▼
┌────────────────────────┐
│ User approves on       │
│ Discord                │
└──────────┬─────────────┘
           │
           ▼
┌────────────────────────┐
│ Discord redirects:     │
│ /callback?code=&state= │
└──────────┬─────────────┘
           │
           ▼
┌────────────────────────┐
│ Callback handler:      │
│ 1. Validate CSRF state │
│ 2. Exchange code       │
│ 3. Fetch /users/@me    │
│ 4. Store identity      │
│ 5. Redirect + toast    │
└────────────────────────┘
```

### Required OAuth2 Scopes

| Scope | Purpose |
|-------|---------|
| `identify` | Get user ID and username |

**Note:** The `identify` scope does NOT grant DM permission. See limitation below.

### Critical Limitation: DMs Require Mutual Server

**Discord has no OAuth2 scope for sending DMs to users without a mutual server.**

| Workaround | Implementation |
|------------|----------------|
| **Require mutual server** (chosen) | The page offers the invitation in `DISCORD_INVITE_URL` before linking |
| **Use webhooks only** | Post to channels, not user DMs |
| **Skip Discord DMs** | Focus on Telegram + Email |

### Credential Model

DMs are sent with the application's **bot token** (`DISCORD_BOT_TOKEN`), never with a user OAuth
token. The OAuth2 code exchange serves one call — `/users/@me` — to learn who is linking; the
returned access/refresh tokens are discarded, so nothing user-scoped is stored or refreshed.

| Column | Content |
|--------|---------|
| `discord_user_id` | For DM channel creation |
| `discord_username` | For display |
| `is_active` | False once Discord refuses a DM (403) |
| `reached_at` | When Discord first accepted a DM; null again once it refuses |

---

## Web Push Channel

Unlike Telegram/Discord, there's no account-linking flow. The subscription lives in the browser and is created client-side via the Push API — no redirect, no deep link.

| Aspect | Detail |
|--------|--------|
| **Connection** | Browser permission prompt (must be a user gesture) → `PushManager.subscribe()` → `POST /api/notifications/push` tells every channel, then stores the subscription |
| **Scope** | Per-device, not per-account — one row per browser/device, capped at 10/user (oldest evicted) |
| **Env** | `VAPID_PUBLIC_KEY` (ships to the client), `VAPID_PRIVATE_KEY` (server secret), optional `VAPID_SUBJECT` (contact URI; defaults to the site URL when it is https, so production sets none) — generate with `bunx web-push generate-vapid-keys` |
| **Payload** | Declarative Web Push JSON, no PII in the payload: title = brand name, body = a generic category line |
| **Pruning** | A 404/410 from the push service on send deletes that endpoint's subscription (`deletePushSubscriptionByEndpoint`) |
| **Disconnection** | Sign-out unsubscribes the current device (`#lib/pwa/sign-out.ts` `signOutAndFlush()`); other devices keep receiving push |

See [../pwa.md](../pwa.md) for the full design record — payload contract, iOS caveats, and the delivery-mode decision.

---

## Channel Health Monitoring

### Failure Detection

| Channel | Failure Signal | Action |
|---------|---------------|--------|
| **Telegram** | 403 Forbidden | Bot blocked - mark inactive |
| **Discord** | 50007 or 50278 (no shared server) | Cannot DM user - mark inactive |
| **Discord** | 401 Unauthorized | Bot token invalid - the delivery fails, the account stays active |
| **Any** | 429, 5xx, timeout | Retried; dead-lettered for an admin once the budget is spent |

### Inactive Channel UI

The settings page shows an *Inactive* badge and the connect button again. Linking again reactivates the same row, and so does an accepted test message from the [account setup](../security/account-setup.md).

### Test message

Every newly linked channel gets a test message at once (`channel-test.ts`), and the answer of the service is kept as `reached_at`.

---

## Disconnection

`DELETE /api/notifications/channels/{telegram|discord}` removes the link. Push is switched off per device, without a notice: signing out does the same, and it takes the device itself.

### A changed channel is a security event

`channel-linking.ts` records `channel.linked` / `channel.unlinked` in the audit log and sends a security notice:

| Change | Who is told | When |
|--------|-------------|------|
| Telegram or Discord linked | Every channel but the new one | After the link |
| Telegram or Discord unlinked | Every channel, the leaving one included | Before the link is removed; a channel that does not answer cannot hold it up |
| Push allowed on a new device | Every channel and the other devices | Before the device is stored |

A working link is never replaced, so nobody can swap the owner's chat for their own in silence: it has to be disconnected first. A link the provider has refused (`is_active = false`) may be replaced.

---

## Security Considerations

| Risk | Mitigation |
|------|------------|
| **Bot token theft** | Env var only, never persisted or logged |
| **CSRF in OAuth** | Validate state parameter from secure cookie |
| **Verification token brute-force** | Short expiry, rate limit generation |
| **Replay attacks** | Mark tokens as used immediately |
| **Multi-account abuse** | Unique constraint on telegram_chat_id/discord_user_id |

---

## Related

- [./settings.md](./settings.md) - UI for connection management
- [./schema.md](./schema.md) - Database tables for credentials
- [./routing.md](./routing.md) - How providers use credentials
- [../auth.md](../auth.md) - OAuth2 patterns
- [../pwa.md](../pwa.md) - Web push design record (payload contract, subscription lifecycle)
