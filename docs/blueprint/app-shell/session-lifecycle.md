---
description: "How the app warns before a session ends, asks to sign in again and clears the previous account."
---

# Session Lifecycle

How the app shell reacts to the state of the visitor's session: a warning before it ends, a
sign-in-again dialog when it has ended, and nothing of the previous account left behind when the
account goes away.

---

## Session States

`src/lib/state/session.svelte.ts` holds one state per shell. `AppShell` creates it with
`setSessionContext(session)`; everything below reads it with `getSession()`.

| State | Condition | Shell behavior |
|-------|-----------|----------------|
| `valid` | More than 5 minutes left | Normal operation |
| `warning` | 5 minutes or less left | Banner with **Stay signed in**, dismissible |
| `expired` | Time ran out, or `markExpired()` | Dialog over the page: sign in again |
| `revoked` | The layout reports that there is no session any more | The previous account's live state is dropped |

Losing the account needs no redirect from the shell. A protected page's own guard sends the reader
to the login page; a public page stays readable.

---

## Expiry

- **Warning.** `SessionWarningBanner` counts down. Only its title is an alert, so a screen reader
  hears it once and not every second. The reader has five minutes to extend with one click; WCAG
  2.2.1 asks for at least 20 seconds.
- **Extend.** `SessionMonitor` asks Better Auth for the session with `disableCookieCache: true`.
  Without it the cookie cache answers with the old expiry and the renewal is never reached. A
  request that fails leaves the banner up to try again; an answer without a session opens the
  dialog.
- **Expired.** `SessionExpiryDialog` opens on the shared layer stack, replaces an open quick search,
  and links to the login page with `returnTo` set to the current address. It can be closed, so the
  reader can copy text out of the page first. A session renewed meanwhile closes it.

The expiry is the one this tab last heard of. It is a hint for the reader, never a security
boundary: the server checks the session on every request.

### What the page keeps

The dialog sits over the page, so a form keeps its text until the reader leaves for the login page.
After that only a form that uses drafts still has it: [../forms.md](../forms.md).

---

## Losing the Account

Module singletons outlive every component, so the shell clears them by name. When the session's
user goes away or changes, `AppShell` calls `chatbotConversation.setUser(id)`, which drops the
previous account's thread and its resume pointer, and `resetDeskBotSessions()`. This runs in
`AppShell`, not in a component that is mounted only while a session exists: such a component is
destroyed by the very change it should react to, and its cleanup never runs.

**A document serves one account.** Clearing by name covers what somebody remembered to list. So when
a second account appears in the same document, also after a time signed out,
`state/account-shell.svelte.ts` reloads the page: module state, open requests and preloaded data
end with the document that made them. The same account signing in again keeps its page.

**Another tab.** Every tab shares the cookie, so a sign-out or switch in one changes the account of
all. On wake a tab compares the expiry this browser remembers with the one it last heard, which
costs no request. Only when they differ does it ask `GET /api/account/shell`: nobody signed in
refreshes the page's data, another account starts a new document, and the same account with a later
expiry changes nothing. If the server cannot be reached, the tab asks again on the next wake.

**Late answers.** An answer that left with the previous account is dropped when it arrives after a
sign-out or switch. This holds for the account itself and for Vely's stored conversations.

---

## Sensitive Actions

Recent authentication for a sensitive action is a server decision: `src/lib/server/auth/step-up.ts`,
described in [../auth.md](../auth.md).

---

## Component Location

```
src/lib/
├── state/session.svelte.ts               # State, timer, context
└── components/shell/
    ├── AppShell.svelte                   # Creates the state, clears account state
    └── session/
        ├── SessionMonitor.svelte         # Draws the banner and the dialog from the state
        ├── SessionWarningBanner.svelte
        └── SessionExpiryDialog.svelte
```

---

## Related

- [./user-account.md](./user-account.md) - Security settings, session management
- [../auth.md](../auth.md) - Better Auth session configuration
- [../middleware.md](../middleware.md) - Session validation in hooks
- [../error-handling.md](../error-handling.md) - 401 error handling
