# Loading States

Visual feedback during data fetching and navigation. Critical for perceived performance and user confidence.

---

## Loading State Types

| Type | When | Pattern |
|------|------|---------|
| **Initial load** | App shell first render | Skeleton screens |
| **Navigation** | Moving between pages | Progress bar + content skeleton |
| **Data fetch** | API calls within page | Inline skeleton or spinner |
| **Action** | Button click, form submit | Button loading state |
| **Streaming** | SSR streaming response | Progressive reveal |

---

## App Shell Initial Load

The shell structure loads instantly. Content areas show skeletons until data arrives.

### Initial State

```
┌──────────────────────────────────────────────────────────────────────┐
│                                                                      │
│   ┌──────────┐   ┌────────────────────────────────────────────────┐ │
│   │ ▓▓▓▓▓▓▓▓ │   │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓                              │ │
│   │          │   │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░│ │
│   │ ▓▓▓ Nav  │   │ ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░│ │
│   │ ▓▓▓▓▓▓   │   │                                                │ │
│   │ ▓▓▓▓▓    │   │ ┌───────────────┐  ┌───────────────┐          │ │
│   │ ▓▓▓▓▓▓▓  │   │ │ ░░░░░░░░░░░░░ │  │ ░░░░░░░░░░░░░ │          │ │
│   │          │   │ │ ░░░░░░░░░░░░░ │  │ ░░░░░░░░░░░░░ │          │ │
│   │          │   │ └───────────────┘  └───────────────┘          │ │
│   │ ▓▓▓▓▓▓▓▓ │   │                                                │ │
│   └──────────┘   └────────────────────────────────────────────────┘ │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘

▓ = Instant (shell structure, nav items from session)
░ = Skeleton (content loading)
```

### Shell Initialization Sequence

```typescript
// Order of operations to prevent flash and hydration issues

// 1. Theme (before paint - in app.html)
<script>
  const theme = document.cookie.match(/theme=(\w+)/)?.[1] ?? 'system';
  if (theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
  }
</script>

// 2. Shell structure (instant - in +layout.svelte)
// Sidebar, header zones render immediately with static structure

// 3. User data (from session - in +layout.server.ts)
// Name, avatar, notification count loaded server-side

// 4. Page content (streaming - in +page.server.ts)
// Data-dependent content streams in progressively
```

---

## Skeleton Components

`src/lib/components/primitives/skeleton/`: `Skeleton` (`variant`, `width`, `height`, `rounded`),
`SkeletonText` (`lines`), `SkeletonAvatar` (`size`) and `SkeletonCard`. A bare `Skeleton` is
decoration and hidden from screen readers; the avatar and the card say once, as a `role="status"`,
that something is loading.

---

## Page Loading Patterns

### Navigation Progress Bar

Shows during client-side navigation. Positioned at top of viewport.

`src/lib/components/shell/NavigationProgress.svelte` follows `navigating` from `$app/state`: it
creeps towards 95% and never claims more, completes when the navigation does, and hides 300 ms later.
A navigation that starts inside those 300 ms cancels the hiding.

### Page Content Skeleton

```svelte
<!-- src/routes/(app)/dashboard/+page.svelte -->
<script lang="ts">
  import { SkeletonCard } from '#lib/components/primitives/skeleton/index.ts';

  let { data } = $props();
</script>

<PageHeader title="Dashboard" />

{#await data.stats}
  <!-- Skeleton while loading -->
  <div class="grid grid-cols-3 gap-4">
    {#each Array(3) as _}
      <SkeletonCard />
    {/each}
  </div>
{:then stats}
  <!-- Actual content -->
  <div class="grid grid-cols-3 gap-4">
    {#each stats as stat}
      <StatCard {stat} />
    {/each}
  </div>
{/await}
```

---

## Streaming with SvelteKit

Use streaming to show content progressively as it loads.

### Server Load Function

```typescript
// src/routes/(app)/dashboard/+page.server.ts
export const load = async ({ locals }) => {
  // Fast data - return immediately
  const user = locals.user;

  // Slow data - stream in
  const statsPromise = fetchStats(user.id);
  const activityPromise = fetchRecentActivity(user.id);

  return {
    user,
    stats: statsPromise,        // Streams in
    activity: activityPromise,  // Streams in
  };
};
```

### Client Component

```svelte
<script lang="ts">
  let { data } = $props();
</script>

<!-- User data available immediately -->
<h1>Welcome, {data.user.name}</h1>

<!-- Stats stream in -->
{#await data.stats}
  <StatsSkeletons />
{:then stats}
  <StatsGrid {stats} />
{:catch error}
  <ErrorCard message="Failed to load stats" />
{/await}

<!-- Activity streams in independently -->
{#await data.activity}
  <ActivitySkeleton />
{:then activity}
  <ActivityFeed {activity} />
{:catch error}
  <ErrorCard message="Failed to load activity" />
{/await}
```

---

## Button Loading States

```svelte
<!-- src/lib/components/primitives/button/Button.svelte -->
<script lang="ts">
  let {
    loading = false,
    disabled = false,
    children,
    ...props
  } = $props();
</script>

<button
  disabled={loading || disabled}
  aria-busy={loading}
  {...props}
>
  {#if loading}
    <span class="i-lucide-loader-2 animate-spin" aria-hidden="true" />
    <span class="sr-only">Loading...</span>
  {/if}
  <span class:opacity-0={loading}>
    {@render children()}
  </span>
</button>
```

### Form Submit Pattern

```svelte
<script lang="ts">
  import { superForm } from 'sveltekit-superforms';

  let { data } = $props();

  const { enhance, submitting } = superForm(data.form);
</script>

<form method="POST" use:enhance>
  <!-- form fields -->

  <Button type="submit" loading={$submitting}>
    Save Changes
  </Button>
</form>
```

---

## Inline Loading

For data fetches within a page that don't require full skeleton.

```svelte
<script lang="ts">
  let loading = $state(false);
  let items = $state<Item[]>([]);

  async function loadMore() {
    loading = true;
    try {
      const newItems = await fetchMoreItems(cursor);
      items = [...items, ...newItems];
    } finally {
      loading = false;
    }
  }
</script>

<ul>
  {#each items as item}
    <li>{item.name}</li>
  {/each}
</ul>

<button onclick={loadMore} disabled={loading}>
  {#if loading}
    <span class="i-lucide-loader-2 animate-spin" />
    Loading...
  {:else}
    Load more
  {/if}
</button>
```

---

## Sidebar Loading States

### Notification Badge

```svelte
<!-- Badge shows skeleton until count loads -->
<script lang="ts">
  let { count } = $props();
</script>

{#if count === undefined}
  <Skeleton class="h-4 w-4 rounded-full" />
{:else if count > 0}
  <span class="badge">{count > 99 ? '99+' : count}</span>
{/if}
```

### User Menu

```svelte
<!-- User data from session - available immediately -->
<script lang="ts">
  let { user } = $props();
</script>

{#if user}
  <UserMenuButton {user} />
{:else}
  <!-- Fallback skeleton (rare - session should always exist in /app) -->
  <div class="flex items-center gap-2">
    <SkeletonAvatar size="sm" />
    <Skeleton class="h-4 w-24" />
  </div>
{/if}
```

---

## Error States After Loading

When loading fails, show actionable error state:

```svelte
<script lang="ts">
  let { data } = $props();
</script>

{#await data.items}
  <ItemsListSkeleton />
{:then items}
  <ItemsList {items} />
{:catch error}
  <div class="error-state" role="alert">
    <span class="i-lucide-alert-circle text-error" />
    <h3>Failed to load items</h3>
    <p>{error.message}</p>
    <button onclick={() => invalidate('items')}>
      Try again
    </button>
  </div>
{/await}
```

---

## Accessibility

| Requirement | Implementation |
|-------------|----------------|
| Screen reader | `aria-hidden="true"` on decorative skeletons |
| Progress | `role="progressbar"` with `aria-valuenow` |
| Reduced motion | Disable pulse animation |

```css
@media (prefers-reduced-motion: reduce) {
  .animate-pulse {
    animation: none;
    opacity: 0.7;
  }

  .animate-spin {
    animation: none;
  }
}
```

---

## Performance Tips

| Pattern | Why |
|---------|-----|
| Stream slow data | Show fast content immediately |
| Skeleton matches content | Prevents layout shift (CLS) |
| Avoid nested spinners | One loading indicator per region |
| Use `{#await}` over `{#if loading}` | Built-in error handling |
| Prefetch on hover | `data-sveltekit-preload-data="hover"` |

---

## Component Location

```
src/lib/components/
├── primitives/
│   └── skeleton/
│       ├── Skeleton.svelte
│       ├── SkeletonText.svelte
│       ├── SkeletonCard.svelte
│       ├── SkeletonAvatar.svelte
│       └── index.ts
└── shell/
    └── NavigationProgress.svelte
```

---

## Related

- [./layout.md](./layout.md) - Shell structure
- [../error-handling.md](../error-handling.md) - Error states
- [../state.md](../state.md) - Loading state management
- [./toast.md](./toast.md) - Feedback after loading
