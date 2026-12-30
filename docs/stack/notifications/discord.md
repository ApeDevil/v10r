# Discord Notifications

Discord Bot integration for DM notifications. User linking requires OAuth2 (more complex than Telegram).

## Critical: Webhooks Cannot DM

| Approach | Use Case | Can DM Users? |
|----------|----------|---------------|
| **Bot + OAuth2** | User-specific notifications | Yes |
| **Webhooks** | Channel announcements | No |
| **Bot in Guild** | Server-wide notifications | Only shared server members |

**For user-specific notifications, you need a Bot + OAuth2.**

## Architecture

```
User clicks "Connect Discord"
         │
         ▼
    OAuth2 Flow ─────────────────┐
         │                       │
         ▼                       ▼
   Exchange code         Get discord_user_id
         │                       │
         └───────┬───────────────┘
                 ▼
           Store in DB
                 │
                 ▼
       Bot sends DM to user
```

## Setup

### 1. Create Discord Application

1. Go to [Discord Developer Portal](https://discord.com/developers/applications)
2. Create New Application
3. Go to "Bot" → Create Bot → get `DISCORD_BOT_TOKEN`
4. Go to "OAuth2" → Add redirect URI `{site URL}/account/notifications/settings/discord/callback` —
   `https://www.v10r.dev/account/notifications/settings/discord/callback` in production,
   `http://localhost:5173/account/notifications/settings/discord/callback` locally

### 2. Environment Variables

| Variable | Purpose |
|----------|---------|
| `DISCORD_CLIENT_ID` | OAuth2 client ID |
| `DISCORD_CLIENT_SECRET` | OAuth2 secret |
| `DISCORD_BOT_TOKEN` | Bot authentication |
| `DISCORD_INVITE_URL` | Invitation to the server that the bot shares with people, `https://discord.gg/…`. Without it the account setup does not offer Discord |

The OAuth2 redirect URI is not a variable: it is `DISCORD_OAUTH_CALLBACK_PATH`
(`notifications/config.ts`) on the site URL (`BETTER_AUTH_URL`, `auth/site-url.ts`), so it can
never drift from the deployment it belongs to.

### 3. Required OAuth2 Scopes

| Scope | Purpose |
|-------|---------|
| `identify` | Get user ID and username |

**Authorizing the app does not let the bot write to a person.** They must share a server with it.

### 4. Server and invitation

1. Create a server, or take one you have
2. Add the bot: "OAuth2" → URL Generator → scope `bot`, no permissions
3. Create an invitation that never expires and has no use limit
4. Set it as `DISCORD_INVITE_URL`

## User Connection Flow

| Step | Action |
|------|--------|
| 1 | Generate CSRF state token, store in cookie |
| 2 | Redirect to Discord authorization URL |
| 3 | User approves, Discord redirects back with code |
| 4 | Exchange code for a short-lived access token |
| 5 | Fetch user info (`/users/@me`) with it, then discard it |
| 6 | Store discord_user_id + username in database |

## Database Tables

| Table | Columns |
|-------|---------|
| `user_discord_accounts` | user_id, discord_user_id, discord_username, linked_at, is_active, reached_at |

## Token Management

DMs are sent with the bot token (`DISCORD_BOT_TOKEN`). No user access or refresh token is stored,
so there is nothing to refresh and nothing to revoke on disconnect.

## Sending DMs

| Step | API Call |
|------|----------|
| 1 | Create DM channel: `POST /users/@me/channels` with `recipient_id` |
| 2 | Send message: `POST /channels/{channel_id}/messages` |

## Message Formatting

Discord supports rich embeds:

| Element | Purpose |
|---------|---------|
| Title | Main heading |
| Description | Body text |
| Color | Sidebar color (hex) |
| URL | Clickable title |
| Timestamp | ISO 8601 format |
| Components | Action buttons |

### Button Types

| Style | Behavior |
|-------|----------|
| Link (5) | Opens URL in browser |
| Primary/Secondary | Triggers interaction (requires bot handler) |

## Rate Limits

| Endpoint | Limit |
|----------|-------|
| Global | 50 requests/second |
| Per channel | 5 messages/5 seconds |
| DM creation | 10/second |

Discord returns `429 Too Many Requests` with `Retry-After` header.

## Webhooks (Channel Notifications)

For announcements to a channel (not user-specific):

| Feature | Details |
|---------|---------|
| Setup | Create webhook in Discord channel settings |
| Auth | Webhook URL contains token (no OAuth needed) |
| Use case | Team announcements, status updates |
| Limitation | Cannot send DMs |

## Known Limitations

| Limitation | Impact | Workaround |
|------------|--------|------------|
| User must authorize OAuth | Can't DM arbitrary users | Clear connection flow |
| No shared server | Refused with 50278 (checked 30 December 2026) | Invitation before linking |
| DMs can be disabled | Refused with 50007 | Mark inactive and say so on the page |
| No read confirmation | Accepted is not read | A test message right after linking |

## Security Considerations

| Risk | Mitigation |
|------|------------|
| Bot token theft | Env var only, never persisted |
| OAuth state bypass | Validate state parameter (CSRF) |
| Rate limit abuse | Per-user rate limiting |

## Comparison with Telegram

| Factor | Discord | Telegram |
|--------|---------|----------|
| User linking | OAuth2 (complex) | Deep link (simple) |
| Token management | None (bot token + discord_user_id) | None (chat_id only) |
| Setup complexity | Higher | Lower |
| Message formatting | Rich embeds | Markdown |
| Rate limits | Stricter | More lenient |

**Recommendation:** Prioritize Telegram for simpler integration. Discord is better for gaming/community apps where users are already engaged.

## Related

- [README.md](./README.md) - Notification architecture
- [telegram.md](./telegram.md) - Telegram integration (simpler)
- [../auth/better-auth.md](../auth/better-auth.md) - OAuth patterns
