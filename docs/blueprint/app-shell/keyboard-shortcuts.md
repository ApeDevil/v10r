# Keyboard Shortcuts

Central registry for all keyboard shortcuts in the app shell. Enables discoverability, conflict resolution, and accessibility.

**Rules.** A plain key does nothing while the person types in a field; Ctrl, ⌘ and Escape work
everywhere. A shortcut matches the character typed, not the key's position, so `?` works on every
layout. With Ctrl or ⌘ held on a layout without Latin letters (Russian `л`), the key's Latin letter
counts instead. Held keys, input methods and autofill are ignored. Ctrl and ⌘ are one modifier on
every system, so on a Mac Ctrl+K opens search too, instead of deleting to the end of the line.

---

## Shortcut Registry

### Global Shortcuts (Always Active)

| Shortcut | Action | Component |
|----------|--------|-----------|
| `⌘K` / `Ctrl+K` | Open Quick Search | CommandPalette |
| `⌘J` / `Ctrl+J` | Toggle Vely chatbot (open ↔ minimize) | Chatbot (chatbot-session) |
| `?` | Open keyboard shortcuts help | ShortcutsDialog |
| `Ctrl+Shift+R` / `⌘⇧R` | Shuffle the style | StyleState |
| `Escape` | Close current modal/overlay | Global |

### Navigation Shortcuts

| Shortcut | Action | Context |
|----------|--------|---------|
| `G` then `H` | Go home | Global |
| `G` then `S` | Go to account settings | Global |
| `G` then `D` | Go to the docs | Global |

### Quick Search Shortcuts (When Open)

| Shortcut | Action |
|----------|--------|
| `↑` / `↓` | Navigate results |
| `Enter` | Select highlighted item |
| `Escape` | Close Quick Search |

### Vely Chatbot Shortcuts (When Open)

| Shortcut | Action |
|----------|--------|
| `Enter` | Send message |
| `Shift+Enter` | New line |
| `Escape` | Minimize Vely (parks the thread; does **not** destroy it) |
| `⌘J` / `Ctrl+J` | Minimize (toggle) |

The `×` button is the only gesture that ends a thread. Esc/minimize keep it alive — restore from the sidebar trigger or the mobile bubble.

### Desk Shortcuts (While `/showcases/desk` Is Mounted)

The desk dispatches its own chords: `DeskShortcuts` matches keyboard events against the same
`composePanelMenus()` array the panel kebab renders (`Ctrl+W` on the Panel floor's *Close
Panel*, `Ctrl+Shift+E/P` on the View menu, panel-registered chords such as `Ctrl+S`), plus
`Ctrl+Alt+1–9` for workspaces. How the shell learns them is *display-only*: the desk registers
each chord with `dispatch: false` under the `desk` category while mounted, the `?` dialog
lists them under **Desk**, and the shell handler never fires them — one chord, one
dispatcher. Each panel's *About* dialog shows the same chords, derived from the same array
(`shortcutTableMarkdown`). Panel-scoped keys that are not chords — the Explorer's `F2`
(rename) and `M` (move to…) — are declared on their context-menu items
(`context-menu-items.ts`) and shown beside them on the pointer projection; the tree's
keydown reads the declaration (`treeKeyOf`). The View toggles' chords are declared on the
activity-bar items (`#lib/desk/panels.ts`) — the bar tooltip and the View row read the same
field. Desk chords fire from inside the editor's textarea too (the matcher has no
"not while editing" guard; every chord is a modifier chord and the array is per focused
panel), which is why no panel may declare a chord the browser owns in a text field. On the
mobile projection the View chords do not exist, like the View menu.

---

## Shortcuts Help Modal

Pressing `?` opens `ShortcutsDialog`, the shared `Dialog` primitive over
`getShortcutsByCategory()`: whatever is registered is listed, grouped as Global, Navigation and Desk.
A shortcut cannot work without being discoverable, because one entry carries both.

---

## Registry and Dispatch

- `registerShortcut({ id, keys, description, category, action })` returns its own unregister
  function. The root layout registers the global set and calls the returned functions on unmount.
- `keys` is written the way a reader says it: `mod+k`, `?`, `g h`. `mod` is Ctrl or ⌘.
- Shift counts only with a letter. Any other character already is what Shift made of the key, so
  help is `?` and never `shift+/`, which only one keyboard layout would produce.
- Two keys form a sequence when the second follows within 500 ms.
- Plain keys are ignored in an input, a textarea, a select and editable text. Modifier chords and
  Escape work there too.
- An input method composing text, a held key repeating, and the keyless `keydown` a browser sends
  when it fills a form are ignored everywhere.
- The first registered match wins, and nothing warns about a second. Check the dialog before
  taking a chord.

---

## Accessibility

Every action behind a shortcut is also reachable by pointer and by Tab. **Not built:** a way to
turn single-character shortcuts (`?`, `G H`) off or to remap them, which WCAG 2.1.4 (level A) asks
for because speech input types characters. An adopter who must conform adds that setting or uses
modifier chords only.

---

## Component Location

```
src/lib/
├── shortcuts/
│   ├── registry.ts       # Registration and lookup
│   ├── keyboard.ts       # Keydown to key string, sequences, dispatch
│   └── index.ts          # Exports
└── components/shell/
    └── ShortcutsDialog.svelte
```

---

## Related

- [../quick-search/](../quick-search/) - Quick Search — universal search
- [./ai-assistant.md](./ai-assistant.md) - AI Assistant (persistent Vely chatbot)
- [./layout.md](./layout.md) - Shell integration
