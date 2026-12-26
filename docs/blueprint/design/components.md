# Component Architecture

Accessible, composable UI components built on Bits UI primitives with CVA styling.

This doc explains the **system** — the layers, the rules, how components meet design tokens. It is not a per-component prop catalog; props live in source under `src/lib/components/`. Read the component file for current props.

---

## Layer System

Components are organized in layers. Lower layers are dumber and more reusable; higher layers carry app context.

| Layer | Directory | Purpose | Examples |
|-------|-----------|---------|----------|
| **Bits UI** | (dependency) | Headless, accessible behaviour | `Dialog.Root`, `Select.Trigger` |
| **primitive** | `primitives/` | One styled control or atom; the only layer that renders native controls | Button, IconButton, Input, Textarea, Select, Checkbox, FileInput, SelectableCard, Table |
| **composite** | `composites/` | Primitives composed into a reusable interaction with no feature knowledge | Card, FormField, SplitButton, SelectionBar, CommandPalette, Chatbot |
| **layout** | `layout/` | Structure only | Stack, Cluster, PageContainer |
| **shell** | `shell/` | The application shell: sidebar, navigation, user menu, global banners | AppShell, SidebarAction, NavItem, UserMenu |
| **feature component** | `3d/`, `viz/`, `style/`, `admin/`, `blog/`, `desk/`, `showcases/`, `transparency/`, route `_components/` | Knows one feature's data and rules | ModelViewer, KnowledgeGraph, StylePicker, VizDemoCard |

Vocabulary (also `docs/naming.md`, "Frontend vocabulary"): the **application shell** frames every
page; a **page** is one route; a **section** is a titled part of a page; a **view** is an MCP App
View only (`AppView`), never a page or a perspective. A component is named for what it is, not for
where it sits: `Panel` belongs to the Desk's dock leaves.

```
Bits UI (headless)
    ↓ wrap with CVA styles
primitives (styled atoms)
    ↓ compose
composites (molecules / organisms)
    ↓ use in
pages
```

- **Bits UI** handles accessibility, keyboard nav, ARIA.
- **primitives** add consistent styling via CVA + UnoCSS + design tokens.
- **composites** add business logic, layout, feature behavior.

### Barrel Exports

```typescript
// src/lib/components/index.ts
export * from './composites';
export * from './layout';
export * from './primitives';
// viz/ and shell/ are intentionally excluded from the default barrel.
```

`viz/` is excluded so Chart.js / Three.js don't enter the default bundle — import from `#lib/components/viz` directly. `shell/` is excluded because it's app-specific — import from `#lib/components/shell`. The same applies to `3d/`.

```svelte
<script>
  import { Button, Input, Card, FormField } from '#lib/components/index.ts';
  import { Chart } from '#lib/components/viz/index.ts';
  import { AppShell } from '#lib/components/shell/index.ts';
</script>
```

---

## Component-First Rule

**Never use a raw HTML element when a project component exists.** Raw `<input>`, `<button>`, `<select>`, `<textarea>` bypass the design system and break visual consistency. Check every layer for an existing component before reaching for a raw element.

### The gate

`src/lib/component-first.gate.test.ts` makes the rule executable (Stage 8D). It parses every
`.svelte` file with the Svelte compiler (`src/lib/native-controls.ts`), finds native controls and
ARIA widget roles outside `primitives/`, and fails on one that has no disposition in
`src/lib/component-first.exceptions.ts`, and on an entry whose control is gone. Hidden inputs and
headless trigger children (`{#snippet child({ props })}<button {...props}>`) need no entry.

| Disposition | When |
|-------------|------|
| `specialized` | The control is the reason its component exists: a drag handle, an SVG node, a crop frame, the sidebar's dual-mode action (`SidebarAction`), the section-tab link (`NavTab`) |
| `justified` | The native element is required: a honeypot, a drop zone, a hidden form carrier, a diagnostic comparing native and primitive; or a named follow-up |
| `desk` | Coordinated with the Desk refactor (D-14); Desk paths only |

A wrapper whose only purpose is passing the gate is not a remediation: extend the primitive (a
`ref`, a `look`, `indeterminate`, `loading`) or add the missing one, as Stage 8D did with
IconButton, FileInput, SelectableCard, the sortable `TableHeaderCell` and the composer `Textarea`.

---

## How Components Meet Design Tokens

Styling flows through **CVA → UnoCSS utilities → token-backed CSS variables**. Components never hardcode colors or spacing; every value resolves to a token defined in `app.css` (see [tokens.md](./tokens.md)).

### CVA Variant Pattern

Variants are defined in a sibling `.ts` file, typed, and merged onto the element with `cn` (a `clsx` wrapper in `#lib/utils/cn.ts`).

```typescript
// src/lib/components/primitives/button/button.ts
import { cva, type VariantProps } from 'class-variance-authority';

export const buttonVariants = cva(
  ['inline-flex items-center justify-center rounded-md font-medium',
   'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
   'disabled:pointer-events-none disabled:opacity-50'],
  {
    variants: {
      variant: {
        default: 'bg-fg text-bg hover:bg-primary hover:text-on-primary',
        primary: 'bg-primary text-on-primary',
        outline: 'border border-border bg-transparent text-fg',
        ghost: 'text-fg',
      },
      size: { sm: 'h-8 px-3', md: 'h-10 px-4', lg: 'h-12 px-6', icon: 'h-10 w-10' },
    },
    defaultVariants: { variant: 'default', size: 'md' },
  }
);

export type ButtonVariants = VariantProps<typeof buttonVariants>;
```

```svelte
<!-- Button.svelte (shape) -->
<script lang="ts">
import { buttonVariants, type ButtonVariants } from './button.ts';
import { cn } from '#lib/utils/cn.ts';
// props extend HTMLButtonAttributes & ButtonVariants
</script>

<button class={cn(buttonVariants({ variant, size }), className)} {...restProps}>
  {@render children()}
</button>
```

> **Tokens that UnoCSS can't extract** (opacity modifiers on CSS-variable colors like `bg-muted/10`, variant colors, nested color keys) are handled with scoped CSS using `color-mix()` or `var(--color-*)` directly. See `Button.svelte` and `Input.svelte` for the pattern, and the project memory notes on UnoCSS extraction limits.

### Composition Pattern

Composites assemble primitives and pass content via snippets. Canonical example:

```svelte
<!-- composites/card/Card.svelte (shape) -->
<article class={cn('rounded-lg border border-border bg-bg shadow-sm', className)}>
  {#if header}<header class="border-b border-border px-fluid-4 py-fluid-3">{@render header()}</header>{/if}
  {#if children}<div class="px-fluid-4 py-fluid-4">{@render children()}</div>{/if}
  {#if footer}<footer class="border-t border-border px-fluid-4 py-fluid-3">{@render footer()}</footer>{/if}
</article>
```

```svelte
<Card>
  {#snippet header()}<h3 class="text-fluid-lg font-semibold">Title</h3>{/snippet}
  <p>Content.</p>
  {#snippet footer()}<Button size="sm">Action</Button>{/snippet}
</Card>
```

---

## Conventions

Every component in the system follows these. Match them when adding one.

- **Folder per component.** `name/Name.svelte` + `name.ts` (CVA, if variant-driven) + `index.ts` barrel.
- **Props via `$props()` with a typed `Props` interface.** Extend the matching `HTML*Attributes` for native pass-through; spread `...restProps` onto the root element.
- **Bindable state via `$bindable()`** for two-way props (`open`, `value`).
- **Content via snippets** (`children`, named snippets), rendered with `{@render}`.
- **Events lowercase** (`onclick`, `oninput`, `onchange`), forwarded as props.
- **`class` prop merged last** through `cn(...)` so callers can override.
- **No hardcoded colors or spacing** — token-backed utilities only.

### Icons

Pure-CSS icons via UnoCSS `presetIcons`. Lucide is the only registered set. Render an `i-lucide-*` class on a `<span>`; size with the `text-icon-*` tokens.

```svelte
<span class="i-lucide-home text-icon-md"></span>
```

Icons used dynamically (from data structures or string props) must be safelisted in `uno.config.ts`, since UnoCSS cannot extract them at build time.

---

## Accessibility

| Requirement | How |
|-------------|-----|
| Keyboard navigation | Bits UI primitives |
| Focus management | Automatic focus trap in modals (Bits UI) |
| ARIA | Bits UI provides correct roles/attributes |
| Reduced motion | Respect `prefers-reduced-motion` |

All interactive primitives carry a visible focus ring:

```
focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary
```

Icon-only controls need screen-reader text:

```svelte
<button>
  <span class="i-lucide-x text-icon-sm"></span>
  <span class="sr-only">Close dialog</span>
</button>
```

---

## Finding a Component

The live inventory is the source tree, not this doc.

- **Browse** `src/lib/components/<layer>/` — each folder is one component.
- **Read** the component's `.svelte` (props) and `.ts` (variants).
- **Live gallery:** `/showcases/ui` renders the components with controls (see [pages.md](../pages.md)).

---

## Showcase Catalog Coverage

A working showcase proves a feature. But "proven by use" and "found in the catalog" are different guarantees: a barrel export with no catalog entry is invisible to the gallery — and to the search/chatbot index built from it — even when it runs on every page.

**Rule: barrel membership ⇒ catalog entry.** Anything exported from `#lib/components` is a copyable contract and earns an entry under `/showcases/ui/*` — a `DemoCard` carrying a live demo plus a `ComponentDoc` (props + notes).

### Meta-chrome exception

Some composites **are** the showcase's own chrome — `NavSection`, `SectionList`, `PageHeader`, `ShowcaseHead`, `ShowcaseLayout`, `NavTab`. Mounting one inside a demo card re-instantiates the page's own frame: duplicate scroll observers, colliding `<nav>` landmarks, a second sticky context, or the PageHeader singleton-context hang. **Document meta-chrome by contract: keep the `ComponentDoc`, swap the live demo for a static facsimile, and point to the real instance already on the page. Never mount a second live copy.** `NavSection` is the worked example (`_sections/NavigationSection.svelte`).

**Triage test:** does the component couple to **window scroll**, a **document-global lookup** (`getElementById`), a **singleton context**, or a **colliding landmark**? Yes → document by contract — unless that behavior goes dormant inside the static demo box. Only chrome that actively fights the page needs the facsimile. `PageHeader` is the contrast: it is chrome, but its scroll-coupling sleeps in a non-scrolling box and it manages its own margins, so it live-demos safely (the `chrome={false}` prop is the escape hatch for the singleton clash). No → ordinary live demo.

### Audit status

The composites catalog has drifted from the barrel: ~30 composites exported, only a handful rendered in the `composites/` index (others live in sibling routes like `menus/`, `tables/`, `splits/`). Reconcile catalog ↔ barrel as a follow-up, applying the triage above.

| Candidate | Verdict | Status |
|-----------|---------|--------|
| `NavSection` | Meta-chrome (scroll, sticky context, `<nav>`) | Documented by contract ✅ |
| `PageHeader` | Chrome, but scroll-coupling stays dormant in a static demo box | Live demo ✅ (`chrome={false}` escape hatch) |
| `ShowcaseHead` | Meta-chrome (reads the current showcase's title, purpose, docs and pattern from page data) | Pending |
| `ShowcaseLayout` | Meta-chrome (nests ShowcaseHead + NavTab) | Pending |
| `SectionList` | Meta-chrome (scroll, sticky context, `<nav>`) | Pending |
| `NavTab` | Meta-chrome (sticky, landmark) | Pending |
| `NavGrid` | Benign (`<nav>` grid wrapper) | Live demo |
| `Dock`, `DiagGrid` | Triage pending | Pending |

---

## Summary

| What | How |
|------|-----|
| Base library | Bits UI (headless) |
| Styling | CVA + UnoCSS + token CSS variables |
| Layers | primitives → composites → layout → shell → branding → ui → viz |
| Default rule | Component-First — no raw elements when a component exists |
| Icons | UnoCSS presetIcons (`i-lucide-*` classes) |
| Props | `$props()` with typed interface, `$bindable()` |
| Slots | Snippets (`{#snippet}` / `{@render}`) |
| Events | lowercase (`onclick`) |

---

## Related

- [README.md](./README.md) - Design philosophy and component rules
- [tokens.md](./tokens.md) - Design tokens (colors, spacing, z-index)
- [styling.md](./styling.md) - UnoCSS configuration, fluid scales
- [forms.md](../forms.md) - Form patterns using these components
- [app-shell/](../app-shell/README.md) - Shell components (Sidebar, NavItem, etc.)
- [ai/README.md](../ai/README.md) - Chatbot implementation and provider configuration
- [pages.md](../pages.md) - `/showcases/ui` component gallery

---

## Sources

- [Bits UI Documentation](https://bits-ui.com/)
- [CVA Documentation](https://cva.style/docs)
- [UnoCSS presetIcons](https://unocss.dev/presets/icons)
- [Svelte 5 Snippets](https://svelte.dev/docs/svelte/snippet)
