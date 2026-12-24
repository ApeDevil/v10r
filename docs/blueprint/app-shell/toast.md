# Toast Notifications

Ephemeral feedback messages that appear in response to user actions. Distinct from the notification center (persistent) - toasts are immediate, temporary, and action-specific.

---

## When to Use

| Use Toast | Use Notification Center |
|-----------|------------------------|
| Form saved successfully | New comment on your post |
| Item deleted | System maintenance scheduled |
| Settings updated | Security alert |
| Error during action | Export ready for download |
| Copied to clipboard | Someone mentioned you |

**Rule:** Toasts are for **feedback on user-initiated actions**. Notifications are for **events that happen independently**.

---

## Toast Types

| Type | Icon | Use Case |
|------|------|----------|
| `success` | `i-lucide-check-circle` | Action completed |
| `error` | `i-lucide-x-circle` | Action failed |
| `warning` | `i-lucide-alert-triangle` | Action succeeded with caveats |
| `info` | `i-lucide-info` | Neutral information |

Every type stays 5 seconds unless the caller passes a duration; `0` keeps it until it is dismissed.
Pass `0` when the message is the only place the reader can learn the fact or take the action (WCAG
2.2.1).

---

## Wireframe

```
                                    ┌────────────────────────────────┐
                                    │ ✓ Settings saved               │
                                    │                          [✕]  │
                                    └────────────────────────────────┘

                                    ┌────────────────────────────────┐
                                    │ ✗ Failed to delete item        │
                                    │   Network error. Try again?    │
                                    │                   [Retry] [✕]  │
                                    └────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────┐
│                                                                      │
│   Sidebar        Main Content                                        │
│                                                                      │
│                                                                      │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

**Position:** Top-right corner, below any sticky headers. Stacks vertically, oldest on top.

---

## Implementation

### Toast Store

SSR-safe context factory, `src/lib/state/toast.svelte.ts`. The root layout creates the instance once with `setToastContext()`; child components read it with `getToast()`.

The API is `{ items, success, error, warning, info, show, remove, countDown, hold }`. Each toast carries a `message` string and an optional `action` (`{ label, onclick }`, rendered as a project Button). `success`/`error`/`warning`/`info` are convenience wrappers with no action support; `show({ type?, message, duration?, action? })` is the general entry point — pass `duration: 0` to keep the toast until the user dismisses it or the action fires.

### Toast Container

`src/lib/components/composites/toast/ToastContainer.svelte` shows the five oldest toasts and is
rendered once by the shell. It owns the clock: a toast's time starts when it is on screen
(`countDown(id)`), so a sixth toast waits its turn and is not lost unseen, and it stops while the
pointer or the focus is on the toast (`hold(id)`), so an Undo can be reached.

---

## Usage Examples

Read the context with `getToast()`, then call `success`/`error`/`warning`/`info` with a message string and optional duration.

### Form Submission

```svelte
<script lang="ts">
  import { getToast } from '#lib/state/toast.svelte.ts';
  import { superForm } from 'sveltekit-superforms';

  const toast = getToast();

  const { enhance } = superForm(data.form, {
    onResult({ result }) {
      if (result.type === 'success') {
        toast.success('Settings saved');
      } else if (result.type === 'failure') {
        toast.error('Failed to save settings');
      }
    },
  });
</script>
```

### Error with Manual Dismiss

```svelte
<script lang="ts">
  import { getToast } from '#lib/state/toast.svelte.ts';

  const toast = getToast();

  async function fetchData() {
    try {
      const res = await fetch('/api/data');
      if (!res.ok) throw new Error('Failed to fetch');
      return await res.json();
    } catch (error) {
      // duration 0 = stays until manually dismissed
      toast.error('Failed to load data. Check your connection and try again.', 0);
    }
  }
</script>
```

### Clipboard Copy

```svelte
<script lang="ts">
  import { getToast } from '#lib/state/toast.svelte.ts';

  const toast = getToast();

  async function copyToClipboard(text: string) {
    await navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard');
  }
</script>
```

### Persistent Toast with Action

```svelte
<script lang="ts">
  import { getToast } from '#lib/state/toast.svelte.ts';

  const toast = getToast();

  function notifyUpdateAvailable() {
    toast.show({
      type: 'info',
      message: 'A new version is available.',
      duration: 0, // stays until dismissed or the action fires
      action: { label: 'Reload', onclick: () => location.reload() },
    });
  }
</script>
```

Consumer: `#lib/components/shell/UpdatePrompt.svelte` shows exactly this toast — once per session, 30 minutes after `updated.current` (from `$app/state`) flips true and the user hasn't navigated.

---

## Stacking Behavior

| Scenario | Behavior |
|----------|----------|
| Multiple toasts | Stack vertically, newest at the bottom |
| More than 5 | The rest wait; their time starts when they appear |
| Page navigation | Toasts persist (the context lives in the root layout) |

---

## Accessibility

| Requirement | Implementation |
|-------------|----------------|
| Screen reader | One `aria-live="polite"` region, in the page before its first message |
| Role | None on a toast: a live region inside a live region is read twice |
| Focus | Never taken; a toast that has focus stays |
| Dismiss | A labelled 44px close button |

On a phone the region spans the width; from 768px it sits top right, 420px at most.

---

## Related

- [./notifications.md](./notifications.md) - Persistent notification center
- [../forms.md](../forms.md) - Superforms integration
- [../error-handling.md](../error-handling.md) - Error feedback patterns
- [../state.md](../state.md) - Svelte 5 state patterns
- [../pwa.md](../pwa.md) - Update flow (`UpdatePrompt` uses the toast action slot)
