# Shell layout: adoption guide

Read `blank-project.md` first. You need no package, no UnoCSS and no component system for the shell itself.

**Core files**

| File | Take |
|---|---|
| `src/lib/components/shell/AppShell.svelte` | Only the markup from the skip link to `<Footer />`. The rest is palette, chatbot, session, consent and toasts |
| `src/lib/components/shell/SidebarRail.svelte` | Rail: hover on desktop, click on tablet |
| `src/lib/components/shell/SidebarDrawer.svelte`, `SidebarFab.svelte`, `src/lib/utils/focus-trap.ts` | Phone drawer. A native `<dialog>` with `showModal()` replaces most of it |
| `src/lib/state/sidebar.svelte.ts` | The stored layout, read inside `try`. Skip width, broadcast and `apiFetch` |
| `src/app.html` | The inline script that restores the open sidebar before first paint |

**Must hold**

1. Below 768 px: a drawer opened by a labelled button. 768 to 1023 px: a rail that expands by click. From 1024 px: a rail that expands on hover.
2. Hover lies over the page; a pinned sidebar moves it: main is padded by the expanded width. v10r pads by the rail only.
3. The pin needs a visible button (v10r shows one only in its showcase) and is restored before first paint by a small inline
   script in `app.html` that sets an attribute on `<html>`; CSS reads the attribute. Going below 1024 px unpins.
4. The tablet rail needs a real button with `aria-expanded`; a click handler on the `<aside>` cannot be reached by keyboard.
5. The drawer takes focus, keeps Tab inside, and closes on Escape, on the backdrop and after navigation.
6. First stop is a skip link to `<main id tabindex="-1">`. The links are real `<a>` in the server HTML, with `aria-current="page"`.
7. Unreadable stored state means "not pinned", never an error.

**Leave out** `page-header` when pages have an `h1`, `navigation-structure` when sections have no subpages, the design tokens.

**Ignore in `docs/blueprint/app-shell/layout.md`**: the samples with `1024px`/`1025px` (desktop starts at 1024), `sidebar.unpin()`
(it is `togglePin()`), the extra `.content-grid` padding (it pads twice), "arrow keys navigate items" (only submenus do).

**Added from the retest, not tested again**

- Dimensions are in `docs/blueprint/app-shell/sidebar.md`: rail 56 to 60 px, expanded 240 px, drawer `min(320px, 85vw)`, button 56 px.
- From 1024 px, a device without hover (`(hover: none)`) needs the same toggle button as the tablet; keyboard focus inside the rail expands it.
- The expanded tablet rail closes on Escape, a press outside, focus leaving it, and navigation.
- After a link in the drawer, focus goes to `<main>`. After Escape or the backdrop it goes back to the button.
- A native `<dialog>` lets Tab leave for the browser's own controls; wrap it if the need says "inside".
- `<footer>` stands beside `<main>`, not inside it. Loading a narrow window does not erase a stored pin; crossing below 1024 px does.
