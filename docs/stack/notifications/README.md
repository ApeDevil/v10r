# Notifications

Multi-channel notification system with user-controlled routing. Users connect their preferred channels and choose which notifications go where.

## Architecture

```
┌───────────────────────────────────────────────────────────────────────────────┐
│                         Notification Router                                   │
│               (checks user settings, routes to channels)                      │
├──────────────┬──────────────┬──────────────┬──────────────┬──────────────────┤
│    Email     │   Telegram   │   Discord    │   Web Push   │     In-App       │
│   (Resend)   │    (Bot)     │  (Bot+OAuth) │   (VAPID)    │   (Database)     │
│  On request  │   Optional   │   Optional   │   Optional   │   Always On      │
└──────────────┴──────────────┴──────────────┴──────────────┴──────────────────┘
```

Web push delivers synchronously (no outbox row) — see [../../blueprint/pwa.md](../../blueprint/pwa.md).

## Contents

| File | Topics |
|------|--------|
| **[resend.md](./resend.md)** | Email provider, templates, deliverability, DNS setup |
| **[telegram.md](./telegram.md)** | Bot setup, deep linking, user connection flow |
| **[discord.md](./discord.md)** | Bot setup, OAuth2 flow, DM notifications |

**Web Push** has no separate stack doc — provider (VAPID), subscription lifecycle, and the payload contract live in [../../blueprint/pwa.md](../../blueprint/pwa.md).

## User Settings Model

Users control notifications through a **Channel × Type Matrix** (notification channels are **Settings** per [../../foundation/user-data.md](../../foundation/user-data.md)). `security` has no toggle and goes to every connected channel:

|              | Email | Telegram | Discord | Push |
|--------------|:-----:|:--------:|:-------:|:----:|
| **mention**  |   ✓   |    ✓     |    ✓    |  ✓   |
| **comment**  |   ✓   |    ✓     |    ✓    |  ✓   |
| **system**   |   ✓   |    ✓     |    ✓    |  ✓   |
| **security** |  ✓*   |    ✓*    |   ✓*    |  ✓*  |
| **success**  |   ✓   |    -     |    -    |  -   |
| **follow**   |   ✓   |    ✓     |    ✓    |  ✓   |

*\*Required - cannot be disabled*

Push is also per-device, not per-account — see [blueprint/notifications/settings.md](../../blueprint/notifications/settings.md#push-card-per-device).

### Notification Types

The `notificationTypeEnum` has 6 values:

| Type | Examples |
|------|----------|
| **mention** | Someone @mentions you |
| **comment** | Replies and comments |
| **system** | System status, announcements |
| **success** | Completed actions, confirmations |
| **security** | Logins, security events |
| **follow** | New follower |

## Channel Connection Flow

| Channel | Method | Complexity |
|---------|--------|------------|
| **Email** | Always connected via account | None |
| **Telegram** | Deep link (`t.me/Bot?start=token`) | Low |
| **Discord** | OAuth2 authorization | Medium |
| **Web Push** | Browser permission prompt + `PushManager.subscribe()` | Low |

### Telegram Flow
1. User clicks "Connect Telegram" → generates verification token
2. Opens Telegram deep link → user sends `/start` to bot
3. Bot verifies token → links `chat_id` to user account

### Discord Flow
1. User clicks "Connect Discord" → OAuth2 redirect
2. User approves access → app receives tokens
3. Store `discord_user_id` → bot can now send DMs

## Database Tables

| Table | Purpose |
|-------|---------|
| `user_telegram_accounts` | Telegram chat_id per user |
| `user_discord_accounts` | Discord user_id |
| `push_subscriptions` | Per-device Web Push subscription (endpoint + keys), N rows per user |
| `notification_settings` | Per-type channel toggles |

## Design Decisions

### Why Custom Routing?

| Factor | Rationale |
|--------|-----------|
| Database | PostgreSQL only (no MongoDB/Redis) |
| User linking | Telegram/Discord linking is DIY regardless |
| Complexity | Simpler for 3-4 channels |
| Stack alignment | Matches our serverless-first approach |

**Decision**: Custom routing that delivers right after the response, with retries by an in-process `setInterval` worker on the persistent container (`jobs/delivery-scheduler.ts` + `jobs/notification-delivery.ts`) or the daily `/api/cron/due` sweep on serverless. Inngest is design-intent only — not a dependency. See [../../blueprint/notifications/](../../blueprint/notifications/) for implementation.

### Why Email Only on Request?

- **Metered** - Resend's free tier ends at 100 emails a day; the other channels are free
- **Interrupting** - One digest a day replaces an email per event
- **Still the floor for security** - Everyone has an address, so security notices always go there

### Why Not SMS?

- High cost ($0.0075+ per message)
- User friction (phone number required)
- Regional complexity
- Reserved for critical alerts only (2FA fallback)

## Related

- [../vendors.md](../vendors.md) - Provider pricing and alternatives
- [../capabilities/gdpr.md](../capabilities/gdpr.md) - Consent for marketing notifications
- [../auth/better-auth.md](../auth/better-auth.md) - User identification
- [../capabilities/pwa.md](../capabilities/pwa.md) - Push notifications (browser-based)
