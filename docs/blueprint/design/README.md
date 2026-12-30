# Design System

The strategic foundation for Velociraptor's visual language.

---

## Design Philosophy

Five principles that guide every design decision:

### 1. Clarity Over Cleverness

Obvious beats innovative. Users should understand interfaces instantly, not admire them.

```
Bad:  Icon-only navigation with hover tooltips
Good: Labeled navigation with icons as enhancement
```

### 2. Content First

UI serves content, not the reverse. Reduce visual noise. Let information breathe.

```
Bad:  Decorative borders, shadows everywhere, busy backgrounds
Good: Whitespace, subtle dividers, content as the hero
```

### 3. Progressive Disclosure

Show what's needed now. Reveal complexity on demand.

```
Bad:  All options visible at once
Good: Primary actions visible, secondary in menus/dropdowns
```

The principle is spelled out in
[foundation/explosive-discovery.md](../../foundation/explosive-discovery.md) — Explosive
Discovery, on a page and across a journey. When a menu, toolbar or page offers more than
~5 ± 2 simultaneous choices, review it with [explosive-discovery.md](./explosive-discovery.md)
— directions over lists, context promotion, one hierarchy per device projection, an expert
path beside every discovery path.

At the scale of one card the same intent is [latent-cards.md](./latent-cards.md) — Latent
Cards: actions rest neutral and take their colour on hover, focus or a touch tap; depth opens
only on a deliberate act.

### 4. Responsive by Default

Every component works on every screen. No "desktop-only" features.

```
Bad:  Horizontal data tables that break on mobile
Good: Cards that stack, tables that scroll or transform
```

### 5. Accessible Always

Accessibility isn't a feature—it's a baseline. WCAG 2.1 AA minimum.

```
Bad:  "We'll add accessibility later"
Good: Contrast, focus states, and keyboard nav from day one
```

---

## Visual Identity

### Personality Traits

| Trait | Expression |
|-------|------------|
| **Professional** | Clean lines, restrained color, consistent spacing |
| **Approachable** | Rounded corners, friendly typography, helpful microcopy |
| **Modern** | Flat design, subtle shadows, contemporary type scale |
| **Efficient** | Dense when needed, spacious when possible, no decoration |

### Aesthetic Direction

```
Minimalist ████████░░ Decorative
Serious    ███████░░░ Playful
Dense      ████░░░░░░ Spacious
Sharp      ███░░░░░░░ Rounded
```

We lean minimal, serious, and spacious—but not extreme. Corners are softened (`rounded-lg`), not pill-shaped. Colors are muted, not gray.

### Typography Character

- **Headings**: Bold, tight letter-spacing, clear hierarchy
- **Body**: Comfortable reading measure (45-75 characters)
- **UI**: Slightly smaller, medium weight, functional
- **Code**: Monospace, distinct from prose

---

## Theming Architecture

Three-tier token system enables flexibility without chaos:

```
┌─────────────────────────────────────────────────────────┐
│  PRIMITIVES (Raw Values)                                │
│  blue-500: #3b82f6                                      │
│  spacing-4: 1rem                                        │
│  font-sans: 'Inter', system-ui                          │
└────────────────────────┬────────────────────────────────┘
                         │ referenced by
                         ▼
┌─────────────────────────────────────────────────────────┐
│  SEMANTIC TOKENS (Meaning)                              │
│  --color-primary: var(--blue-500)                       │
│  --color-bg: var(--neutral-50)                          │
│  --spacing-section: var(--spacing-7)                    │
└────────────────────────┬────────────────────────────────┘
                         │ consumed by
                         ▼
┌─────────────────────────────────────────────────────────┐
│  COMPONENT TOKENS (Specific)                            │
│  --button-bg: var(--color-primary)                      │
│  --card-padding: var(--spacing-4)                       │
│  --input-border: var(--color-border)                    │
└─────────────────────────────────────────────────────────┘
```

### Why This Matters

| Change Level | Scope | Example |
|--------------|-------|---------|
| **Primitive** | Everything using that value | Change `blue-500` = all blues shift |
| **Semantic** | All uses of that meaning | Change `--color-primary` = all primary elements |
| **Component** | Single component | Change `--button-bg` = only buttons |

**Rule**: Components consume semantic tokens, not primitives. This enables theming.

---

## Customization Points

What users CAN easily change (designed for flexibility):

| Category | Customizable | How |
|----------|--------------|-----|
| **Brand Colors** | Primary, success, warning, error | CSS variables in `app.css` |
| **Dark Mode** | Full palette swap | `.dark` class on `<html>` |
| **Typography** | Font family, fluid scale | Theme config + CSS variables |
| **Spacing** | Fluid scale multipliers | Theme config |
| **Border Radius** | Global roundness | Single CSS variable |
| **Shadows** | Elevation scale | CSS variables |

What's intentionally FIXED (for coherence):

| Category | Fixed | Why |
|----------|-------|-----|
| **Breakpoints** | 640/768/1024/1280/1536 | Content-based, well-tested |
| **Z-index scale** | Defined layers | Prevents z-index wars |
| **Focus states** | Ring style + offset | Accessibility consistency |
| **Transition timing** | Easing functions | Motion coherence |

### Quick Theme Override

```css
/* app.css - Brand customization (colors are OKLCH) */
:root {
  /* Change these to rebrand */
  --color-primary: oklch(0.42 0.27 290);
  --color-primary-hover: oklch(0.52 0.16 60);

  /* Roundness — the radius scale (set by data-radius, override here to pin) */
  --radius-sm: 0.25rem;
  --radius-md: 0.375rem;
  --radius-lg: 0.5rem;
  --radius-xl: 0.75rem;
  --radius-full: 9999px;

  /* Fonts — the three families (also set by data-typography) */
  --font-heading: 'Your Heading Font', system-ui;
  --font-body: 'Your Body Font', system-ui;
  --font-mono: 'Your Mono Font', ui-monospace;
}
```

---

## Accessibility Baseline

### Target: WCAG 2.1 AA

| Requirement | Implementation |
|-------------|----------------|
| **Color Contrast** | 4.5:1 text, 3:1 UI elements |
| **Focus Visible** | 2px ring, offset, high contrast |
| **Keyboard Navigation** | All interactive elements reachable |
| **Screen Reader** | Semantic HTML, ARIA where needed |
| **Motion** | Respect `prefers-reduced-motion` |
| **Text Sizing** | Works at 200% zoom |

### Non-Negotiables

1. **Never rely on color alone** - Use icons, patterns, or text
2. **Focus must be visible** - No `outline: none` without replacement
3. **Touch targets** - Minimum 44x44px on mobile
4. **Skip links** - Present on every page
5. **Form labels** - Every input has one (visible or sr-only)

### Implementation

```svelte
<!-- Focus ring utility (built into components) -->
<button class="focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">

<!-- Reduced motion -->
<div class="motion-safe:transition-all motion-reduce:transition-none">

<!-- Skip link -->
<a href="#main" class="sr-only focus:not-sr-only">Skip to content</a>
```

---

## Motion Language

### Personality: Quick & Subtle

Animations feel responsive, not showy. Users shouldn't wait for animations.

| Trait | Value |
|-------|-------|
| **Speed** | Fast (150-250ms typical) |
| **Easing** | Ease-out for entrances, ease-in for exits |
| **Distance** | Short movements (8-24px) |
| **Frequency** | Sparse—only when meaningful |

### When to Animate

| Use Animation | Skip Animation |
|---------------|----------------|
| State changes (open/close) | Static content |
| Feedback (success/error) | Text appearance |
| Spatial transitions (modals, drawers) | Every hover state |
| Loading states | Decorative flourishes |

### Duration Scale

```css
--duration-instant: 0ms;      /* Immediate feedback */
--duration-fast: 150ms;       /* Micro-interactions */
--duration-normal: 250ms;     /* Standard transitions */
--duration-slow: 400ms;       /* Complex animations */
--duration-slower: 600ms;     /* Page transitions (rare) */
```

### Easing

```css
--ease-default: cubic-bezier(0.4, 0, 0.2, 1);  /* Smooth default */
--ease-out: cubic-bezier(0, 0, 0.2, 1);         /* Decelerate in */
```

### Reduced Motion

Always respect user preference:

```svelte
<script>
  import { fly } from 'svelte/transition';

  const prefersReducedMotion =
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
</script>

{#if visible}
  <div transition:fly={{ y: prefersReducedMotion ? 0 : 20, duration: 200 }}>
    Content
  </div>
{/if}
```

---

## Design Decisions Log

Key choices and their rationale:

### UnoCSS over Tailwind

| Factor | Decision |
|--------|----------|
| **Choice** | UnoCSS with `preset-uno` |
| **Why** | Faster build, on-demand generation, better DX with attributify |
| **Trade-off** | Smaller ecosystem, less documentation |
| **Reversibility** | High—class names are Tailwind-compatible |

### Fluid Typography over Breakpoints

| Factor | Decision |
|--------|----------|
| **Choice** | `clamp()` with `rem + vw` |
| **Why** | Smooth scaling, fewer media queries, respects zoom |
| **Trade-off** | Harder to calculate, less precise control |
| **Reversibility** | Medium—would require touching all text utilities |

### CSS Variables over Tailwind Theme

| Factor | Decision |
|--------|----------|
| **Choice** | CSS custom properties for colors |
| **Why** | Runtime theming, dark mode without rebuilding |
| **Trade-off** | Slightly more CSS, less Tailwind tooling |
| **Reversibility** | Low—core to theming strategy |

### Container Queries for Components

| Factor | Decision |
|--------|----------|
| **Choice** | `@container` over media queries for components |
| **Why** | Components adapt to context, not viewport |
| **Trade-off** | Newer API (but well-supported in 2024+) |
| **Reversibility** | Medium—component-level change |

### Bits UI over Radix/Headless

| Factor | Decision |
|--------|----------|
| **Choice** | Bits UI primitives |
| **Why** | Svelte-native, unstyled, accessible by default |
| **Trade-off** | Smaller community than React alternatives |
| **Reversibility** | Low—component architecture depends on it |

### CVA for Variants

| Factor | Decision |
|--------|----------|
| **Choice** | Class Variance Authority |
| **Why** | Type-safe variants, clean API, works with any CSS |
| **Trade-off** | Extra dependency, learning curve |
| **Reversibility** | Medium—variants are centralized |

---

## Color Philosophy

### Light Mode First

Design in light mode, adapt to dark. Not the reverse.

### Semantic Over Literal

Name colors by purpose, not appearance:

```css
/* Bad - literal */
--blue-button: #3b82f6;
--light-gray-bg: #f8fafc;

/* Good - semantic */
--color-primary: #3b82f6;
--color-bg: #f8fafc;
```

### Disciplined Palette

Resist adding colors. Every new color needs justification. The shipped system:

| Category | Members | Purpose |
|----------|---------|---------|
| **Neutral** | bg, fg, body, heading, muted, border, subtle | Backgrounds, text, borders |
| **Primary** | primary (+ hover, container, dim), on-primary | Brand, primary actions |
| **Secondary** | secondary, on-secondary | Supporting surfaces |
| **Accent** | accent (+ hover, container), on-accent | Analogous highlight |
| **Feedback** | success, warning, error, info (each with light variants) | Status |
| **Surfaces** | surface-0/1/2/3 | Elevation — level 0 is the app background; 1-4 are resolved relatively (`parent + 1`), not fixed floors. See [tokens.md](./tokens.md#surface-tonal-elevation) |
| **Charts** | chart-1…chart-8 | Data series |

Each color family carries on-* foreground pairs for contrast. Dark mode swaps the lot via `.dark`.

---

## Component Design Rules

### 1. Composition Over Configuration

Build from small pieces. Don't make mega-components with 20 props.

```svelte
<!-- Bad: Monolithic -->
<Card
  title="Hello"
  subtitle="World"
  image="/img.jpg"
  actions={[...]}
  variant="horizontal"
/>

<!-- Good: Composable -->
<Card>
  <Card.Image src="/img.jpg" />
  <Card.Content>
    <Card.Title>Hello</Card.Title>
    <Card.Subtitle>World</Card.Subtitle>
  </Card.Content>
  <Card.Actions>...</Card.Actions>
</Card>
```

### 2. Variants via CVA

All visual variations defined in one place:

```typescript
const button = cva('base-classes', {
  variants: {
    intent: { primary: '...', secondary: '...', ghost: '...' },
    size: { sm: '...', md: '...', lg: '...' }
  },
  defaultVariants: { intent: 'primary', size: 'md' }
});
```

### 3. Slots Over Children When Typed

Use Svelte 5 snippets for complex composition:

```svelte
<Dialog>
  {#snippet trigger()}<Button>Open</Button>{/snippet}
  {#snippet content()}<p>Dialog content</p>{/snippet}
</Dialog>
```

### 4. Escape Hatch via `class`

Every component accepts `class` for overrides:

```svelte
<Button class="w-full">Full Width</Button>
```

---

## File Structure

```
src/
├── app.css                    # CSS variables, global styles
├── lib/
│   └── styles/
│       └── tokens.ts          # Exported token values for UnoCSS
├── uno.config.ts              # UnoCSS theme configuration
│
docs/blueprint/
├── design.md                  # This file - philosophy & strategy
├── tokens.md                  # Token values & scales
├── styling.md                 # Implementation techniques
└── components.md              # Component patterns
```

---

## Related

- [tokens.md](./tokens.md) - Concrete token values and scales
- [styling.md](./styling.md) - UnoCSS, fluid techniques, container queries
- [components.md](./components.md) - Component architecture, patterns, and showcase catalog coverage (meta-chrome exception)
- [explosive-discovery.md](./explosive-discovery.md) - Nested Depth: the review heuristic for dense menus and pages (choice trigger, context promotion, projections, the five-part review output)
- [latent-cards.md](./latent-cards.md) - Latent Cards: actions that rest neutral and wake on hover, focus or a touch tap; depth opens only on purpose
- [read-aloud.md](./read-aloud.md) - Read aloud as Adaptive Content Narration: substantial sections of rendered content get a control automatically, by one language-weighed policy decided in the build; on-device voices only; the control, scoping, language, overrides, fallback and invariants
- [read-aloud-provisioned-voice.md](./read-aloud-provisioned-voice.md) - A provisioned voice: the browser-local neural voice prototype of Read aloud (showcase, engine and voice decision, flow, rights and privacy findings, resource contract, evidence)
- [voice-input.md](./voice-input.md) - Voice input: speech to editable text on three paths, the rules it shares with Read aloud, browser limits, cost, adoption with and without a server
- [app-shell/](../app-shell/README.md) - Layout structure and navigation

---

## Sources

- [Design Docs at Google](https://www.industrialempathy.com/posts/design-docs-at-google/)
- [Tokens in Design Systems - EightShapes](https://medium.com/eightshapes-llc/tokens-in-design-systems-25dd82d58421)
- [Design Tokens - Material Design 3](https://m3.material.io/foundations/design-tokens/overview)
- [WCAG 2.1 Guidelines](https://www.w3.org/WAI/WCAG21/quickref/)
