# Sidebar

The sidebar is the primary navigation element, adapting responsively for desktop and mobile.

---

## Responsive Behavior

The sidebar adapts asymmetrically for ergonomics:

| Viewport | Position | Behavior |
|----------|----------|----------|
| **Desktop** | Left | Open beside the page from 1200px on a first visit; closed, a rail that expands on hover |
| **Mobile** | Right | Off-canvas drawer, thumb-accessible |

### Desktop: Rail + Expand

```
Collapsed (Rail):          Expanded (Hover):
┌────┬─────────────┐       ┌──────────┬─────────────┐
│ 🏠 │             │       │ 🏠 Home  │             │
│ 📊 │   Content   │  →    │ 📊 Stats │   Content   │
│ ⚙️ │             │       │ ⚙️ Settings            │
└────┴─────────────┘       └──────────┴─────────────┘
  56px                        240px
```

Dimensions from [../design/tokens.md](../design/tokens.md#sidebar):
- **Rail width:** `--sidebar-rail-width` — derived from the expanded width by `sidebarGeometry()` (`state/sidebar-width.ts`); `app.css` holds the default width's geometry, and `app.html` sets a stored width's before the first paint.
- **Open or closed:** from 1200px the sidebar starts open, so a first visitor reads every menu name. The button at its bottom closes it or keeps it open, and that choice is stored on the device (`localStorage`, `sidebar-state`); nothing is stored before the visitor decides. An open sidebar stands beside the page (`main` is padded by its width); a rail expanded by hover lies over it. Below 1024px there is no room to keep it open, and a stored choice waits for a wider window.
- **Open before hydration:** a page is served with the rail closed, because only the browser knows the window and the choice. When the sidebar will be open, `app.html` marks the root `data-sidebar-restore` before the first paint: the rail is drawn at its expanded width, the page is padded beside it, and nothing transitions. The marker is lifted at the first root style write after it, the sidebar state's geometry effect, which runs after hydration has drawn the open shell. Lifting it forces a layout first, because a CSS transition starts from the style after a change: lifting the marker in the same style update would animate the shell open anyway. No cookie or server read is added, so file-served pages stay shared.
- **Expanded width:** `--sidebar-expanded-width` — user-configurable 160–320px (default 240px).
- **Trigger:** Hover to look, or the button at the bottom to keep it open
- **Position:** Left side (LTR reading flow)

### Mobile: Right-Side Drawer

```
Closed:                    Open:
┌─────────────────┐        ┌─────────────┬─────┐
│                 │        │             │     │
│     Content     │   →    │   Overlay   │ Nav │
│                 │        │   (dimmed)  │     │
│             [⚙] │        │             │     │
└─────────────────┘        └─────────────┴─────┘
           FAB                          Drawer
```

- **Position:** Right side (thumb-friendly for right-handed users)
- **Trigger:** Floating Action Button (FAB) in bottom-right corner
- **Animation:** Slides in from right
- **Overlay:** Dimmed backdrop, tap to close
- **Drawer width:** `--sidebar-mobile-width` = min(320px, 85vw) — see [../design/tokens.md](../design/tokens.md#sidebar)

---

## FAB Trigger

```
┌─────────────────────────┐
│                         │
│                         │
│                         │
│                     ┌──┐│
│                     │☰ ││  ← 56x56px, 16px from edges
│                     └──┘│
└─────────────────────────┘
```

- **Size:** 56x56px (Material Design standard)
- **Position:** Fixed, bottom-right, 16px margin
- **Icon:** Hamburger (☰). No X state: while the drawer is open the FAB is under the scrim,
  and the drawer has its own close control
- **Z-index:** Above content, below drawer
- **Clearance:** floating controls lie over the page, so the document has
  `scroll-padding-bottom: var(--fab-reserve-bottom)` (`src/app.css`) at every width. Whatever the browser
  brings into view, a control taking focus, an anchor or `scrollIntoView`, comes to rest above
  the control row, never under it (WCAG 2.4.11). While a finger scrolls, content still passes
  beneath the button; that is what a floating control is, and one more scroll clears it. A
  page that pins content to the bottom of the viewport reserves `--fab-reserve-bottom` itself,
  as the desk's mobile view does.

---

## Sidebar Anatomy

The sidebar is divided into three zones:

```
┌──────────────────────┐
│  🦖 Logo             │  ← Header: Branding
│  🔍 Search...    ⌘K  │  ← Search trigger (opens Quick Search)
│  💬 Ask AI...    ⌘J  │  ← AI trigger (opens AI Assistant)
├──────────────────────┤
│  🏠 Dashboard        │
│  📁 Projects      ▼  │  ← Body: Navigation
│  📊 Analytics        │
│  ⚙️ Settings      ▼  │
│                      │
│                      │
│      (flexible)      │
│                      │
├──────────────────────┤
│  ┌────┐              │
│  │ JD │ John Doe     │  ← Footer: User menu
│  └────┘ john@ex.com  │
└──────────────────────┘
```

### Zones

| Zone | Content | Behavior |
|------|---------|----------|
| **Header** | Logo/branding | Fixed, always visible |
| **Body** | Navigation items | Scrollable if overflow |
| **Footer** | User avatar + menu | Fixed, always visible |

### Header Triggers

The sidebar header contains triggers for both Quick Search and AI Assistant, adapting to sidebar state:

```
Rail (56px):              Expanded (240px):
┌────┐                    ┌──────────────────────┐
│ 🦖 │                    │  🦖 Velociraptor     │
│ 🔍 │ ← icon only        │  🔍 Search...    ⌘K  │ ← styled as input
│ 💬 │ ← icon only        │  💬 Ask AI...    ⌘J  │ ← styled as input
├────┤                    ├──────────────────────┤
```

- **Rail mode**: Search icon button, click opens Quick Search
- **Expanded mode**: Fake input (styled like Input but not editable), shows `⌘K` hint
- **Both**: Clicking opens Quick Search

---

## User Menu

The user menu sits at the bottom of the sidebar, anchored to the viewport:

```
┌────────────────────────────┐
│  ┌────┐                    │
│  │ AV │  Display Name    ▼ │  ← Dropdown trigger
│  └────┘  email@example     │
└────────────────────────────┘
```

- **Avatar:** 32-40px, initials or image
- **Name:** Truncated if too long
- **Email:** Muted, smaller text
- **Dropdown:** Account, preferences, logout

### User Menu Dropdown

```
┌────────────────────────┐
│  👤 Profile            │
│  🎨 Theme: Dark    ▸   │  ← Submenu for theme
│  ───────────────────   │
│  🚪 Sign out           │
└────────────────────────┘
```

Side submenus (▸) are anchored flyouts on the **rail only** (`data-elevation="3"`,
8px offset). In the mobile drawer the menu itself is a **static surface pinned to
the bottom-left screen edge** (`ContentStatic`, plain fixed CSS — clear of the
right-anchored drawer), and Theme/Language open a second static panel **stacked
on top of it**, staggered 8px right / 12px up, with a back row as the touch
dismissal. Elevation strata: drawer E1 → menu E2 → panel E3. The drawer, each
open menu, and the stacked panel register in the layer-stack singleton
(`#lib/state/layer-stack.svelte.ts`), so Escape/overlay-click peel exactly one
layer at a time — the panel stops Bits UI's escape-defer chain with
`escapeKeydownBehavior="close"`. See the elevation ladder in
[design/tokens.md](../design/tokens.md).

The drawer also **yields** — it closes itself when a competing full-screen
surface opens (a desk panel drawer or commands sheet, the command palette, the
Vely sheet), keeping one scrim on screen at a time with no import edge between
shell and dock. The guard is `layerStack.ownsTop('sidebar-drawer')`, never a
bare `top !== 'sidebar-drawer'`: the drawer's own user menu is a layer too, and
a blanket check closed the drawer — unmounting the menu with it — on the very
tap that opened it. Ownership travels by Svelte context (`setLayerScope` /
`getLayerScope`), so it survives the portal that moves menu DOM to `<body>`;
each layer stores the owner chain it was pushed with, because an owner can close
while its descendant stays open (the menu closes as its sign-out confirm opens).
**Anything rendered inside the drawer that registers a layer must push it with
`getLayerScope()`** or the drawer will treat it as a competing surface.

**Sign out** does not act immediately — it opens a destructive `ConfirmDialog`
(itself registered as a `confirm-dialog` layer, so on mobile Escape peels the
dialog before the drawer).
