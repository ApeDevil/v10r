# Notification Settings UI

Frontend architecture for channel connections and notification settings management.

> **Terminology:** Notification channel configuration is a **Setting** (affects functionality) per [../../foundation/user-data.md](../../foundation/user-data.md).

---

## Route Structure

```
/account/notifications/settings/
├── +page.svelte                  # Main: connections + preferences
├── +page.server.ts               # Load + default action (save preferences)
└── discord/
    └── callback/
        ├── +page.svelte          # "Connecting..." loading state
        └── +page.server.ts       # Exchange code, store identity, redirect
```

There is no `telegram/callback` route — Telegram links via `/api/notifications/telegram/connect` plus the bot webhook (`/api/webhooks/telegram`).

---

## Page Layout

One card per channel, the free ones first: in the app, push, Telegram, Discord, email. Each card says in one sentence what the channel does and what it never does. Below them: how email arrives, quiet hours, one save button.

---

## Channel Connection Cards

### Connected State

```
┌─────────────────────────────────────────────────────────────────┐
│ 📱 Telegram                                    ✓ Connected      │
│ @username                                                       │
│ Last notification: 2 hours ago                                  │
│                                                                  │
│                                               [Disconnect]      │
└─────────────────────────────────────────────────────────────────┘
```

### Disconnected State

```
┌─────────────────────────────────────────────────────────────────┐
│ 📱 Telegram                                                      │
│ Not connected                                                    │
│                                                                  │
│ Connect to receive instant notifications on Telegram.           │
│                                                     [Connect]   │
└─────────────────────────────────────────────────────────────────┘
```

### Error State

```
┌─────────────────────────────────────────────────────────────────┐
│ 📱 Telegram                                    ⚠️ Disconnected   │
│ @username                                                       │
│                                                                  │
│ Bot was blocked. Reconnect to resume notifications.             │
│                                               [Reconnect]       │
└─────────────────────────────────────────────────────────────────┘
```

---

## Settings Matrix

| Type | Email | Telegram | Discord | Push |
|------|:-----:|:--------:|:-------:|:----:|
| `mention` | off | off | off | on |
| `comment` | off | off | off | on |
| `follow` | off | off | off | on |
| `system` | off | off | off | on |
| `success` | off | — | — | — |
| `security` | always | always | always | always |

The table shows the defaults of a new account (`notification-settings.ts`); a row that exists keeps its values. `on` for push still means only the devices that allowed it. Telegram and Discord start silent after linking, except for security notices, until the user picks types.

Security has no switch: the card says "Security notices always come here". The `*_security` columns are stored but no longer read.

---

## Connection Flows

### Telegram Connection

1. User clicks "Connect Telegram"
2. Form action generates verification token
3. Returns deep link URL
4. Client opens `t.me/Bot?start=TOKEN` in new tab
5. User sends `/start` to bot in Telegram
6. Bot webhook validates token, links account
7. User returns to settings page
8. A reload shows the channel as connected; the page does not poll

### Discord Connection

1. User clicks "Connect Discord"
2. Navigate to Discord OAuth URL (same window on mobile, new tab on desktop)
3. User approves on Discord
4. Discord redirects to `/discord/callback`
5. Callback exchanges code, stores the Discord identity, sends a test message and redirects to the page that linking started on
6. The page says "Discord connected!", or that Discord refused the test message

---

## Push Card (Per-Device)

Push doesn't fit the Channel × Type matrix above — it isn't one account-wide toggle, it's a subscription tied to *this browser on this device*. So it renders as its own card, sourced from browser state (permission + subscription), not from the page's server load:

| State | Card shows |
|-------|------------|
| Subscribed | 4 switches (mention/comment/follow/system) + "Disable on this device" |
| Not subscribed | "Enable push" button (must be a user gesture — browsers reject permission requests from page load) |
| Permission denied | Recovery hint: how to re-enable notifications in browser settings |
| iOS, not installed | Install guidance — iOS only exposes `PushManager` inside the installed home-screen app, never in Safari tabs |

See [../pwa.md](../pwa.md) for the subscribe/unsubscribe flow and payload contract.

---

## Form Actions

The page server defines a single `default` action that saves the settings matrix. Connect and disconnect are not page form actions — they go through the `/api/notifications/*` endpoints.

| Action | Purpose |
|--------|---------|
| `default` | Save settings matrix |

**Connection endpoints (not form actions):**
- Telegram connect: `POST /api/notifications/telegram/connect`
- Discord connect: `GET /api/notifications/discord/authorize` (redirect)
- Disconnect: `DELETE /api/notifications/channels/{telegram|discord}`

---

## Mobile Considerations

### Touch Targets

| Element | Min Size |
|---------|----------|
| Checkboxes | 44×44px (WCAG, Apple HIG) |
| Buttons | 44×44px min height |
| Card tap areas | Full card width |

### OAuth on Mobile

Use `window.location.href` instead of `window.open()` for Discord OAuth:
- Mobile browsers may block popups
- Returning to app is more reliable with same-window navigation

---

## Accessibility

### ARIA Labels

| Element | Label |
|---------|-------|
| Channel card | "Telegram: Connected as @username" |
| Disconnect button | "Disconnect Telegram" |

### Keyboard Navigation

| Key | Action |
|-----|--------|
| Tab | Move between cards and controls |
| Space/Enter | Toggle checkbox, activate button |

### Screen Reader Announcements

- After successful connection: "Telegram connected successfully"
- After settings save: "Notification settings saved"
- After disconnect: "Telegram was told and is now disconnected."

---

## Data Loading

### Load Function

| Data | Source |
|------|--------|
| `channels` | Query all channel tables for user |
| `settings` | Query `notification_settings` row |
| `notificationTypes` | Static config (could be cached) |
| `discordClientId` | Environment variable |
| `discordRedirectUri` | Environment variable |

### Saving

The whole matrix is saved with one button; a toggle changes nothing until then.

---

## Error Handling

| Error | Display |
|-------|---------|
| Token generation failed | Toast: "Failed to generate connection link" |
| OAuth cancelled | URL param → Toast: "Discord connection cancelled" |
| OAuth error | URL param → Toast: "Discord connection failed" |
| Settings save failed | Toast: "Failed to save settings" + revert |
| Discord account linked elsewhere, or another one linked here | URL param → Toast |
| Telegram chat linked elsewhere, or another one linked here | The bot answers in the chat |

---

## Component Structure

```
src/lib/components/composites/notifications/
├── NotificationBadge.svelte    # Unread count badge
├── NotificationCard.svelte     # Single notification row
├── NotificationCenter.svelte   # Inbox panel
├── NotificationFilters.svelte  # Filter controls
├── NotificationPreview.svelte  # Preview/render
└── index.ts                    # Re-exports
```

---

## Related

- [./channels.md](./channels.md) - Backend connection flows
- [./routing.md](./routing.md) - How preferences affect delivery
- [../app-shell/settings.md](../app-shell/settings.md) - Settings page patterns
- [../forms.md](../forms.md) - Form handling patterns
- [../pwa.md](../pwa.md) - Push subscribe/unsubscribe flow, payload contract
