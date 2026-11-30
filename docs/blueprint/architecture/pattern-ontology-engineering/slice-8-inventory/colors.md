# Inventory 2 — hardcoded colors (Slice 8)

Read-only inventory of `/home/user/v10r` (2026-11-30).

## Method (observed)

- `scan-colors.mjs` scans every `.svelte/.ts/.css/.js` file under `src/`, except `src/lib/paraglide/`, for:
  - hex `#rgb/#rgba/#rrggbb/#rrggbbaa`
  - `rgb()/rgba()/hsl()/hsla()/oklch()/oklab()/lab()/lch()/hwb()` with a numeric first argument
  - named CSS colors in a color-property value or a `color/fill/stroke/bg…` string assignment
  - UnoCSS default-palette utilities (`bg-black`, `text-white`, `bg-red-500`, …), which are hardcoded colors too
- `src/app.css` is excluded as the token source (557 `oklch()` values plus 1 named color).
- `classify-colors.mjs` removes duplicates (one literal matched by two patterns) and drops **25 false positives**: GitHub issue numbers in comments (`#9631`, `#9785`, `#2188`, `#2252`, `#8544`), the demo text "Invoice #1042", doc-comment examples, and product-variant names such as `'Olive'`.
- Numeric colors: `0x5865f2` (Discord embed, `src/lib/server/notifications/channels/discord.ts:59`) is the only one. It is listed under sample/third-party.
- The earlier figure of "19 hex in .svelte" is now **20**, in 4 files (PartHighlightLayer, ContrastReadout, GalleryCardSection, ObservatorySection). Non-test `.ts` files add **39 hex**.

## Totals (615 real occurrences after dedupe and false-positive removal)

| class | count | notes |
|---|---|---|
| application theme color | 416 | 400 in `src/lib/styles/random/palette-registry.ts` (the WCAG-validated palette source, legitimate data); 2 in the PWA manifest; 14 in local token overrides in two showcases |
| semantic UI color | 66 | 12 modal scrims `bg-black/50…85`; 9 `text-white` on `bg-primary/success/warning`; 13 `var(--token, green/orange/white)` named fallbacks; white thumbs and knobs (Slider, Switch, OklchColorInput, Calendar); lightbox chrome; 2 QR quiet-zone whites |
| component styling | 35 | 18 email inline styles (server HTML mail); 17 literal box-shadows / dims that duplicate `--shadow-*` tokens |
| visualization encoding | 17 | 5 node-label `fill/stroke: white` in Treemap/DagGraph/TreeGraph/CyclePipeline; 12 in the admin MCP demo swatch map |
| 3D material property | 18 | 15 glTF variant / material colors in `src/lib/3d/customization.ts`; 3 three.js highlight colors and token-read fallbacks |
| sample content / demo data | 17 | GalleryCard SVG slides, seed SVG, an `ax` code snippet, the MCP demo `color` enum default, the Discord brand int |
| scientific / engineering data | 3 | OklchColorInput computed gradient (2); ContrastReadout canvas probe `#000` |
| test fixture | 43 | all in `*.test.ts` |
| **total** | **615** | by extension: `.ts` 489, `.svelte` 126 |

By kind: `fn()` 454 (almost all oklch palette data), named 70, hex 68, UnoCSS palette utilities 23.

**Observed and should be a token today (≈118):** the 66 semantic, 17 non-email styling and 5 viz-label occurrences, plus the 14 showcase token overrides, the 2 manifest colors, the 12 MCP swatches and 2 token-read fallbacks. Inside that set:

- `--color-on-primary` exists (`app.css:17`), yet `src/lib/components/primitives/button/button.ts:13-14` still writes `text-white` / `hover:text-white` for the `default` and `primary` variants. `Button.svelte`'s own `<style>` then overrides that with `var(--color-on-primary)`. The CVA class and the scoped CSS disagree.
- `--shadow-md` is literally `0 4px 6px -1px rgb(0 0 0 / 0.1)` (`app.css:52`), and the same literal is retyped in `SceneCard.svelte:95`, `LinkCard.svelte:87`, `credits/+page.svelte:140` and `ToastContainer.svelte:102`. `WorkspaceZone.svelte:350,456` uses `var(--shadow-lg, <literal fallback>)`, where the fallback is dead code.
- **No scrim / overlay color token exists.** `--z-overlay` exists, but every modal scrim retypes `bg-black/50` (`Dialog`, `Drawer`, `ConfirmDialog`, `InfoDialog`, `StepUpDialog`, `command-palette.ts`, `SidebarDrawer`, two approval dialogs; `/80` in PartPhotoGallery, `/85` in CycleVizCard, plain `bg-black` in ViewerDialog).
- `var(--color-success, green)` / `var(--color-warning, orange)` fallbacks appear in `ModeChip.svelte:49-57`, `ErdDiagram.svelte`, `showcases/auth/{authn,users}` and `PlanCard.svelte`. The tokens are always defined, so the named fallback is a foreign color that only shows when something is broken.
- The doc teaches the violation: `docs/blueprint/design/styling.md:337` shows a `<button class="… bg-primary text-white …">` example.
- Stale comment: `scripts/quality/no-token-opacity.ts` header says "Every project color token is a hex CSS var (src/app.css)". `app.css` tokens are `oklch()` (537 lines). `theme-bridge.gate.test.ts:8` and `tokens.md:455` correctly say OKLCH.

**Legitimately data (should never be tokenized):** palette-registry (it *defines* token values), `3d/customization.ts` material variants, OklchColorInput gradients, the ContrastReadout probe, sample SVG slides and seeds, test fixtures, MCP demo enum values (`'blue'` is a domain value), and the Discord brand color. Email HTML is a separate case: mail clients get no CSS vars. It should still read from **one** email-theme constant module (`send-auth-email.ts` and `notifications/channels/email.ts` each retype `#1a1a1a/#666/#999/#333`).

## What existing gates cover (observed)

| gate | scope | catches | misses |
|---|---|---|---|
| `src/lib/components/viz/_shared/theme-bridge.gate.test.ts` | `components/viz`, `showcases/viz`, `showcases/toolkits/image-kit` (`.svelte/.ts`, non-test) | **quoted** hex literals `'#abc'` and hex-alpha suffix `}33\`` | unquoted CSS hex in `<style>`, `rgb()/rgba()`, named colors (`fill: white` in Treemap/DagGraph/TreeGraph pass today), every file outside the 3 scopes |
| `scripts/quality/no-token-opacity.ts` (`quality:opacity`, in `validate`) | all `src/` `.svelte/.ts` | `<util>-<token>/<n>` opacity modifiers on **app.css** tokens | literal colors of any kind; `bg-black/50` (black is a UnoCSS preset color, not an app token) |
| `src/lib/styles/random/palette-sanitize.test.ts` | palette values injected into `<style>` | non-oklch / injection strings | n/a (validates data, not source) |
| anything else | — | — | No gate checks hardcoded colors in `src/lib/components/{primitives,composites,shell,3d,desk}` or `src/routes/**` outside viz/image-kit. CLAUDE.md's "Never hardcode a color" is **unenforced** there. |

## Gate proposal (inference)

`src/lib/styles/color-literal.gate.test.ts`, syntax-aware where it is cheap:
- `.svelte`: use `svelte/compiler` `parse` to separate the `<style>` CSS AST and the markup attribute values (`class`, `style`, `fill`, `stroke`) from `<script>`.
- `.ts`: scan string and template literals only, never comments. That removes the issue-number false-positive class entirely.

**Must be a token (fail):** in `src/lib/components/**` and `src/routes/**/*.svelte`, any hex / `rgb()` / `hsl()` / `oklch()` / named color / UnoCSS palette utility in:
- CSS declarations
- `class` / `style` attributes
- string literals passed to a color prop

This also covers `var(--x, <literal>)` fallbacks.

**Legitimately data (allowed by path, each with a reason):**

| path | reason |
|---|---|
| `src/app.css` | token source |
| `src/lib/styles/random/palette-registry.ts` | palette data |
| `src/lib/3d/customization.ts` | 3D materials |
| `**/*.test.ts`, `**/*.fixtures.ts` | fixtures |
| `src/lib/server/**/email*.ts`, `send-auth-email.ts` | email; must import from one `email-theme.ts`, so the gate allows literals only in that file |
| `src/lib/server/showcases/store/seed.ts`, `src/lib/showcases/**/demo.ts` | sample content |

Every other site is an explicit per-file allowlist entry with a count and reason, like the controls list. Examples:

| site | count | reason |
|---|---|---|
| `GalleryCardSection.svelte` | 12 | sample SVG slides |
| `OklchColorInput.svelte` | 2 | computed gradient |
| `ContrastReadout.svelte` | 1 | measurement probe |
| `PairingDialog.svelte`, `account/security/+page.svelte` | 1 each | QR quiet zone must be white |
| `PartHighlightLayer.svelte` | 1 | three.js emissive |

**Tokens to add first** (removes ~45 occurrences):
- `--color-scrim` (+ `--color-scrim-strong` for the media lightbox)
- `--color-on-media` (white chrome over photos and 3D)
- a thumb/knob token (`--color-thumb`)

Then replace `text-white` with `text-on-primary` / the `on-*` tokens, and literal shadows with `--shadow-*`.

**Positive controls (must fail):** a fixture `.svelte` with each of:
- `<style>.x{color:#fff}</style>`
- `class="bg-black/50"`
- `fill: white`
- `var(--color-success, green)`
- `rgba(0,0,0,.1)` in `box-shadow`

**Negative controls (must pass):**
- `/* SvelteKit #9785 */`
- `aria-label="Invoice #1042"`
- `color: var(--color-fg)`
- `color-mix(in srgb, var(--color-primary) 30%, transparent)`
- `currentColor`
- a test file with `'#ff0000'`

Replace the theme-bridge gate's hex-only regex with this gate, or have it delegate to this one, so there is one color-literal authority.

## Detail tables (generated by classify-colors.mjs)

### Per-file

| file | count | class(es) |
|---|---|---|
| L/styles/random/palette-registry.ts | 400 | application theme color |
| L/3d/customization.ts | 15 | 3D material property |
| L/styles/random/palette-sanitize.test.ts | 14 | test fixture |
| L/server/auth/send-auth-email.ts | 13 | component styling |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte | 12 | sample content/demo data |
| R/admin/mcp/+page.svelte | 12 | visualization encoding |
| L/server/mcp/demo/tools.test.ts | 9 | test fixture |
| C/3d/PartPhotoGallery.svelte | 8 | semantic UI color |
| R/(public)/showcases/ui/components/_sections/ElevationSection.svelte | 8 | application theme color |
| C/shell/session/SessionWarningBanner.svelte | 7 | semantic UI color |
| C/primitives/ModeChip.svelte | 6 | semantic UI color |
| L/server/mcp/demo/state.pglite.test.ts | 6 | test fixture |
| R/(public)/showcases/ui/tables/_sections/ObservatorySection.svelte | 6 | application theme color |
| L/server/mcp/demo/state.test.ts | 5 | test fixture |
| L/server/notifications/channels/email.ts | 5 | component styling |
| L/workers/palette.test.ts | 5 | test fixture |
| C/primitives/color-input/OklchColorInput.svelte | 4 | scientific/engineering data, semantic UI color |
| C/composites/chatbot/ChatMessage.svelte | 3 | semantic UI color |
| C/3d/PartHighlightLayer.svelte | 2 | 3D material property |
| C/3d/customizer/MaterialPicker.svelte | 2 | semantic UI color, component styling |
| C/composites/toast/ToastContainer.svelte | 2 | component styling |
| C/desk/WorkspaceZone.svelte | 2 | component styling |
| C/primitives/button/button.ts | 2 | semantic UI color |
| C/primitives/calendar/Calendar.svelte | 2 | semantic UI color |
| C/primitives/slider/Slider.svelte | 2 | semantic UI color |
| C/primitives/switch/switch.ts | 2 | semantic UI color |
| C/shell/ShortcutsDialog.svelte | 2 | component styling |
| C/showcases/cycle/CycleVizCard.svelte | 2 | semantic UI color, component styling |
| C/viz/chart/treemap/Treemap.svelte | 2 | visualization encoding |
| C/viz/diagram/erd/ErdDiagram.svelte | 2 | semantic UI color |
| L/dynamic-attributes/codec.test.ts | 2 | test fixture |
| L/server/showcases/store/seed.ts | 2 | sample content/demo data |
| R/(public)/showcases/auth/users/+page.svelte | 2 | semantic UI color |
| R/(public)/showcases/shell/session/+page.svelte | 2 | semantic UI color |
| src/routes/manifest.webmanifest/+server.ts | 2 | application theme color |
| C/3d/SceneCard.svelte | 1 | component styling |
| C/3d/ViewerDialog.svelte | 1 | semantic UI color |
| C/3d/composition/theme-colors.svelte.ts | 1 | 3D material property |
| C/3d/customizer/AccessoryPicker.svelte | 1 | semantic UI color |
| C/admin/PairingDialog.svelte | 1 | semantic UI color |
| C/composites/chatbot/ChatInput.svelte | 1 | semantic UI color |
| C/composites/chatbot/PlanCard.svelte | 1 | semantic UI color |
| C/composites/command-palette/command-palette.ts | 1 | semantic UI color |
| C/composites/confirm-dialog/ConfirmDialog.svelte | 1 | semantic UI color |
| C/composites/info-dialog/InfoDialog.svelte | 1 | semantic UI color |
| C/composites/link-card/LinkCard.svelte | 1 | component styling |
| C/composites/nav-section/NavSection.svelte | 1 | component styling |
| C/composites/reorderable-panes/PaneTabBar.svelte | 1 | component styling |
| C/composites/step-up-dialog/StepUpDialog.svelte | 1 | semantic UI color |
| C/desk/DeskPreferencesDialog.svelte | 1 | component styling |
| C/desk/panels/explorer/TreeNode.svelte | 1 | semantic UI color |
| C/primitives/dialog/Dialog.svelte | 1 | semantic UI color |
| C/primitives/drawer/Drawer.svelte | 1 | semantic UI color |
| C/shell/AppShell.svelte | 1 | semantic UI color |
| C/shell/SidebarDrawer.svelte | 1 | semantic UI color |
| C/shell/UserMenu.svelte | 1 | semantic UI color |
| C/shell/session/SessionExpiryDialog.svelte | 1 | semantic UI color |
| C/showcases/cycle/CyclePipeline.svelte | 1 | visualization encoding |
| C/viz/graph/dag/DagGraph.svelte | 1 | visualization encoding |
| C/viz/graph/tree/TreeGraph.svelte | 1 | visualization encoding |
| C/viz/map/geo/GeoMap.svelte | 1 | component styling |
| C/viz/plot/heatmap/HeatMap.svelte | 1 | component styling |
| L/server/db/schema/mcp/demo-state.ts | 1 | sample content/demo data |
| L/server/mcp/demo/config.ts | 1 | sample content/demo data |
| L/server/mcp/snippet/engine.test.ts | 1 | test fixture |
| L/showcases/ax/demo.ts | 1 | sample content/demo data |
| R/(public)/credits/+page.svelte | 1 | component styling |
| R/(public)/showcases/auth/authn/+page.svelte | 1 | semantic UI color |
| R/(public)/showcases/toolkits/image-kit/_components/ApproveDialog.svelte | 1 | semantic UI color |
| R/(public)/showcases/toolkits/image-metadata/_components/MetadataApprovalDialog.svelte | 1 | semantic UI color |
| R/(public)/showcases/ui/components/_components/ContrastReadout.svelte | 1 | scientific/engineering data |
| R/(public)/showcases/ui/components/_sections/ContentSection.svelte | 1 | semantic UI color |
| R/(public)/showcases/ui/components/_sections/NavigationSection.svelte | 1 | component styling |
| R/(public)/showcases/ui/decorative/ornaments/+page.svelte | 1 | semantic UI color |
| R/(public)/showcases/ui/menus/_sections/OverflowSection.svelte | 1 | semantic UI color |
| R/account/security/+page.svelte | 1 | semantic UI color |
| R/admin/feedback/+page.svelte | 1 | semantic UI color |
| R/admin/mcp/page.server.test.ts | 1 | test fixture |

### Per-occurrence (palette-registry.ts rolled up: 400 oklch() values, all application theme color)

| file:line | literal | class | verdict / target | covered by gate |
|---|---|---|---|---|
| L/3d/customization.ts:184 | `#d4b896` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:185 | `#1b2a4a` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:186 | `#808080` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:187 | `#1a1a1a` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:188 | `#e8c4c4` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:222 | `#ffffff` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:227 | `#e8e8f0` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:230 | `#c44a2f` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:235 | `#daa520` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:242 | `#2c2c54` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:245 | `#8fbc8f` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:292 | `#ff4444` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:302 | `#44aaff` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:319 | `#44aa44` | 3D material property | legit data: glTF variant/material colors | none |
| L/3d/customization.ts:336 | `#ccaa00` | 3D material property | legit data: glTF variant/material colors | none |
| C/3d/PartHighlightLayer.svelte:36 | `#ffffff` | 3D material property | legit: three.js hover emissive | none |
| C/3d/PartHighlightLayer.svelte:40 | `#ffd24a` | 3D material property | fallback when token read fails: prefer token-read + currentColor policy like vizColor | none |
| C/3d/PartPhotoGallery.svelte:57 | `bg-black` | semantic UI color | modal scrim: should be one --color-scrim/overlay token (UnoCSS preset black, so quality:opacity does not see it) | none |
| C/3d/PartPhotoGallery.svelte:165 | `color: white` | semantic UI color | media lightbox chrome over photo/3D (always-dark): should be --color-media-* / scrim tokens | none |
| C/3d/PartPhotoGallery.svelte:171 | `rgb(255 255 255 / 0.6)` | semantic UI color | media lightbox chrome over photo/3D (always-dark): should be --color-media-* / scrim tokens | none |
| C/3d/PartPhotoGallery.svelte:183 | `rgb(255 255 255 / 0.2)` | semantic UI color | media lightbox chrome over photo/3D (always-dark): should be --color-media-* / scrim tokens | none |
| C/3d/PartPhotoGallery.svelte:185 | `rgb(0 0 0 / 0.5)` | semantic UI color | media lightbox chrome over photo/3D (always-dark): should be --color-media-* / scrim tokens | none |
| C/3d/PartPhotoGallery.svelte:186 | `color: white` | semantic UI color | media lightbox chrome over photo/3D (always-dark): should be --color-media-* / scrim tokens | none |
| C/3d/PartPhotoGallery.svelte:193 | `rgb(0 0 0 / 0.8)` | semantic UI color | media lightbox chrome over photo/3D (always-dark): should be --color-media-* / scrim tokens | none |
| C/3d/PartPhotoGallery.svelte:224 | `rgb(255 255 255 / 0.7)` | semantic UI color | media lightbox chrome over photo/3D (always-dark): should be --color-media-* / scrim tokens | none |
| C/3d/SceneCard.svelte:95 | `rgb(0 0 0 / 0.1)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/3d/ViewerDialog.svelte:143 | `bg-black` | semantic UI color | modal scrim: should be one --color-scrim/overlay token (UnoCSS preset black, so quality:opacity does not see it) | none |
| C/3d/composition/theme-colors.svelte.ts:3 | `#8a8f98` | 3D material property | fallback when token read fails: prefer token-read + currentColor policy like vizColor | none |
| C/3d/customizer/AccessoryPicker.svelte:94 | `background: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/3d/customizer/MaterialPicker.svelte:103 | `color: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/3d/customizer/MaterialPicker.svelte:105 | `rgba(0, 0, 0, 0.5)` | component styling | should use a --shadow-* token | none |
| C/admin/PairingDialog.svelte:196 | `background: white` | semantic UI color | QR code quiet-zone background: white is functionally required (scanner contrast); allowlist with reason | none |
| C/composites/chatbot/ChatInput.svelte:167 | `color: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/composites/chatbot/ChatMessage.svelte:123 | `text-white` | semantic UI color | text on primary/success/warning: should be text-on-primary / on-* token | none |
| C/composites/chatbot/ChatMessage.svelte:137 | `text-white` | semantic UI color | text on primary/success/warning: should be text-on-primary / on-* token | none |
| C/composites/chatbot/ChatMessage.svelte:151 | `text-white` | semantic UI color | text on primary/success/warning: should be text-on-primary / on-* token | none |
| C/composites/chatbot/PlanCard.svelte:415 | `color: var(--color-primary-fg, white` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| C/composites/command-palette/command-palette.ts:3 | `bg-black` | semantic UI color | modal scrim: should be one --color-scrim/overlay token (UnoCSS preset black, so quality:opacity does not see it) | none |
| C/composites/confirm-dialog/ConfirmDialog.svelte:53 | `bg-black` | semantic UI color | modal scrim: should be one --color-scrim/overlay token (UnoCSS preset black, so quality:opacity does not see it) | none |
| C/composites/info-dialog/InfoDialog.svelte:116 | `bg-black` | semantic UI color | modal scrim: should be one --color-scrim/overlay token (UnoCSS preset black, so quality:opacity does not see it) | none |
| C/composites/link-card/LinkCard.svelte:87 | `rgb(0 0 0 / 0.1)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/composites/nav-section/NavSection.svelte:165 | `rgb(0 0 0 / 0.06)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/composites/reorderable-panes/PaneTabBar.svelte:233 | `rgba(0, 0, 0, 0.15)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/composites/step-up-dialog/StepUpDialog.svelte:72 | `bg-black` | semantic UI color | modal scrim: should be one --color-scrim/overlay token (UnoCSS preset black, so quality:opacity does not see it) | none |
| C/composites/toast/ToastContainer.svelte:102 | `rgb(0 0 0 / 0.1)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/composites/toast/ToastContainer.svelte:103 | `rgb(0 0 0 / 0.1)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/desk/DeskPreferencesDialog.svelte:382 | `rgba(0, 0, 0, 0.3)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/desk/WorkspaceZone.svelte:350 | `rgb(0 0 0 / 0.1)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/desk/WorkspaceZone.svelte:456 | `rgb(0 0 0 / 0.1)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/desk/panels/explorer/TreeNode.svelte:663 | `color: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/primitives/ModeChip.svelte:49 | `background: color-mix(in srgb, var(--color-success, green` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| C/primitives/ModeChip.svelte:50 | `color: var(--color-success, green` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| C/primitives/ModeChip.svelte:51 | `border-color: color-mix(in srgb, var(--color-success, green` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| C/primitives/ModeChip.svelte:55 | `background: color-mix(in srgb, var(--color-warning, orange` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| C/primitives/ModeChip.svelte:56 | `color: var(--color-warning, orange` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| C/primitives/ModeChip.svelte:57 | `border-color: color-mix(in srgb, var(--color-warning, orange` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| C/primitives/button/button.ts:13 | `hover:text-white` | semantic UI color | text on primary/success/warning: should be text-on-primary / on-* token | none |
| C/primitives/button/button.ts:14 | `text-white` | semantic UI color | text on primary/success/warning: should be text-on-primary / on-* token | none |
| C/primitives/calendar/Calendar.svelte:96 | `color: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/primitives/calendar/Calendar.svelte:100 | `color: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/primitives/color-input/OklchColorInput.svelte:91 | `oklch(0 ${c.toFixed(3)` | scientific/engineering data | legit: computed oklch gradient of the value being edited | none |
| C/primitives/color-input/OklchColorInput.svelte:91 | `oklch(1 ${c.toFixed(3)` | scientific/engineering data | legit: computed oklch gradient of the value being edited | none |
| C/primitives/color-input/OklchColorInput.svelte:316 | `background: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/primitives/color-input/OklchColorInput.svelte:326 | `background: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/primitives/dialog/Dialog.svelte:25 | `bg-black` | semantic UI color | modal scrim: should be one --color-scrim/overlay token (UnoCSS preset black, so quality:opacity does not see it) | none |
| C/primitives/drawer/Drawer.svelte:59 | `bg-black` | semantic UI color | modal scrim: should be one --color-scrim/overlay token (UnoCSS preset black, so quality:opacity does not see it) | none |
| C/primitives/slider/Slider.svelte:120 | `background: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/primitives/slider/Slider.svelte:144 | `background: color-mix(in srgb, var(--color-primary) 5%, whit` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/primitives/switch/switch.ts:28 | `bg-white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/primitives/switch/switch.ts:28 | `dark:bg-black` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/shell/AppShell.svelte:209 | `text-white` | semantic UI color | text on primary/success/warning: should be text-on-primary / on-* token | none |
| C/shell/ShortcutsDialog.svelte:135 | `rgba(0, 0, 0, 0.5)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/shell/ShortcutsDialog.svelte:147 | `rgba(0, 0, 0, 0.2)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/shell/SidebarDrawer.svelte:99 | `bg-black` | semantic UI color | modal scrim: should be one --color-scrim/overlay token (UnoCSS preset black, so quality:opacity does not see it) | none |
| C/shell/UserMenu.svelte:439 | `text-white` | semantic UI color | text on primary/success/warning: should be text-on-primary / on-* token | none |
| C/shell/session/SessionExpiryDialog.svelte:59 | `color: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/shell/session/SessionWarningBanner.svelte:91 | `color: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/shell/session/SessionWarningBanner.svelte:139 | `background: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/shell/session/SessionWarningBanner.svelte:162 | `rgb(255 255 255 / 0.2)` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/shell/session/SessionWarningBanner.svelte:163 | `color: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/shell/session/SessionWarningBanner.svelte:168 | `rgb(255 255 255 / 0.3)` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/shell/session/SessionWarningBanner.svelte:184 | `color: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/shell/session/SessionWarningBanner.svelte:190 | `rgb(255 255 255 / 0.15)` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| C/showcases/cycle/CyclePipeline.svelte:437 | `stroke: white` | visualization encoding | label/stroke on filled node: should use readableTextOn() / on-* token | none |
| C/showcases/cycle/CycleVizCard.svelte:48 | `bg-black` | semantic UI color | modal scrim: should be one --color-scrim/overlay token (UnoCSS preset black, so quality:opacity does not see it) | none |
| C/showcases/cycle/CycleVizCard.svelte:113 | `rgba(0, 0, 0, 0.6)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/viz/chart/treemap/Treemap.svelte:366 | `fill: white` | visualization encoding | label/stroke on filled node: should use readableTextOn() / on-* token | theme-bridge gate scope, but it only matches quoted hex - named/rgba slip through |
| C/viz/chart/treemap/Treemap.svelte:374 | `rgba(255, 255, 255, 0.8)` | visualization encoding | label/stroke on filled node: should use readableTextOn() / on-* token | theme-bridge gate scope, but it only matches quoted hex - named/rgba slip through |
| C/viz/diagram/erd/ErdDiagram.svelte:163 | `background: color-mix(in srgb, var(--color-warning, orange` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| C/viz/diagram/erd/ErdDiagram.svelte:210 | `color: var(--color-warning, orange` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| C/viz/graph/dag/DagGraph.svelte:384 | `fill: white` | visualization encoding | label/stroke on filled node: should use readableTextOn() / on-* token | theme-bridge gate scope, but it only matches quoted hex - named/rgba slip through |
| C/viz/graph/tree/TreeGraph.svelte:331 | `fill: white` | visualization encoding | label/stroke on filled node: should use readableTextOn() / on-* token | theme-bridge gate scope, but it only matches quoted hex - named/rgba slip through |
| C/viz/map/geo/GeoMap.svelte:259 | `rgb(0 0 0 / 0.12)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| C/viz/plot/heatmap/HeatMap.svelte:370 | `rgba(0, 0, 0, 0.15)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| L/dynamic-attributes/codec.test.ts:139 | `#000000` | test fixture | legit data | - |
| L/dynamic-attributes/codec.test.ts:142 | `#ff8800` | test fixture | legit data | - |
| L/server/auth/send-auth-email.ts:36 | `#1a1a1a` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/auth/send-auth-email.ts:38 | `#666` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/auth/send-auth-email.ts:39 | `#18181b` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/auth/send-auth-email.ts:39 | `#fff` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/auth/send-auth-email.ts:40 | `#999` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/auth/send-auth-email.ts:49 | `#1a1a1a` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/auth/send-auth-email.ts:51 | `#666` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/auth/send-auth-email.ts:52 | `#666` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/auth/send-auth-email.ts:53 | `#999` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/auth/send-auth-email.ts:62 | `#1a1a1a` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/auth/send-auth-email.ts:64 | `#666` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/auth/send-auth-email.ts:65 | `#f4f4f5` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/auth/send-auth-email.ts:66 | `#999` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/db/schema/mcp/demo-state.ts:31 | `color: text('color').notNull().default('blue` | sample content/demo data | legit domain data: MCP demo color enum value | none |
| L/server/mcp/demo/config.ts:23 | `color: 'blue` | sample content/demo data | legit domain data: MCP demo color enum value | none |
| L/server/mcp/demo/state.pglite.test.ts:112 | `color: 'blue` | test fixture | legit data | - |
| L/server/mcp/demo/state.pglite.test.ts:113 | `color: 'red` | test fixture | legit data | - |
| L/server/mcp/demo/state.pglite.test.ts:132 | `color: 'green` | test fixture | legit data | - |
| L/server/mcp/demo/state.pglite.test.ts:142 | `color: 'purple` | test fixture | legit data | - |
| L/server/mcp/demo/state.pglite.test.ts:155 | `color: 'yellow` | test fixture | legit data | - |
| L/server/mcp/demo/state.pglite.test.ts:160 | `color: 'yellow` | test fixture | legit data | - |
| L/server/mcp/demo/state.test.ts:29 | `color: vals.color ?? 'blue` | test fixture | legit data | - |
| L/server/mcp/demo/state.test.ts:236 | `color: 'blue` | test fixture | legit data | - |
| L/server/mcp/demo/state.test.ts:237 | `color: 'red` | test fixture | legit data | - |
| L/server/mcp/demo/state.test.ts:249 | `color: 'blue` | test fixture | legit data | - |
| L/server/mcp/demo/state.test.ts:250 | `color: 'red` | test fixture | legit data | - |
| L/server/mcp/demo/tools.test.ts:16 | `color: 'blue` | test fixture | legit data | - |
| L/server/mcp/demo/tools.test.ts:71 | `color: 'blue` | test fixture | legit data | - |
| L/server/mcp/demo/tools.test.ts:72 | `color: 'red` | test fixture | legit data | - |
| L/server/mcp/demo/tools.test.ts:74 | `color: 'red` | test fixture | legit data | - |
| L/server/mcp/demo/tools.test.ts:75 | `color: blue` | test fixture | legit data | - |
| L/server/mcp/demo/tools.test.ts:90 | `color: 'red` | test fixture | legit data | - |
| L/server/mcp/demo/tools.test.ts:111 | `color: 'blue` | test fixture | legit data | - |
| L/server/mcp/demo/tools.test.ts:112 | `color: 'red` | test fixture | legit data | - |
| L/server/mcp/demo/tools.test.ts:123 | `color: 'red` | test fixture | legit data | - |
| L/server/mcp/snippet/engine.test.ts:30 | `#ff0000` | test fixture | legit data | - |
| L/server/notifications/channels/email.ts:29 | `#333` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/notifications/channels/email.ts:32 | `#333` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/notifications/channels/email.ts:38 | `#1a1a1a` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/notifications/channels/email.ts:40 | `#eee` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/notifications/channels/email.ts:41 | `#999` | component styling | email HTML inline styles: CSS vars unavailable in mail clients; should come from one email-theme constant module | none |
| L/server/showcases/store/seed.ts:20 | `#6366f1` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| L/server/showcases/store/seed.ts:21 | `#ec4899` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| L/showcases/ax/demo.ts:79 | `#ff6b6b` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| L/styles/random/palette-sanitize.test.ts:6 | `oklch(0.5 0.1 200)` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:7 | `oklch( 0.62  0.19  29 )` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:12 | `oklch(0.5 0.1 200)` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:13 | `oklch(0.5 0.1 200)` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:14 | `oklch(0.5 0.1 200)` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:15 | `oklch(0.5 0.1 200)` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:19 | `#fff` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:20 | `rgb(0,0,0)` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:21 | `oklch(0.5 0.1 200)` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:33 | `oklch(0.5 0.1 200)` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:34 | `oklch(0.5 0.1 200)` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:35 | `fg: 'red'` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:36 | `oklch(0.62 0.19 29)` | test fixture | legit data | - |
| L/styles/random/palette-sanitize.test.ts:42 | `oklch(0.5 0.1 200)` | test fixture | legit data | - |
| L/workers/palette.test.ts:31 | `#ff0000` | test fixture | legit data | - |
| L/workers/palette.test.ts:37 | `#00ff00` | test fixture | legit data | - |
| L/workers/palette.test.ts:37 | `#0000ff` | test fixture | legit data | - |
| L/workers/palette.test.ts:37 | `#ff0000` | test fixture | legit data | - |
| L/workers/palette.test.ts:61 | `#ff0000` | test fixture | legit data | - |
| R/(public)/credits/+page.svelte:140 | `rgb(0 0 0 / 0.1)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| R/(public)/showcases/auth/authn/+page.svelte:260 | `background: color-mix(in srgb, var(--color-success, green` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| R/(public)/showcases/auth/users/+page.svelte:258 | `background: color-mix(in srgb, var(--color-warning, orange` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| R/(public)/showcases/auth/users/+page.svelte:259 | `border: 1px solid var(--color-warning, orange` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| R/(public)/showcases/shell/session/+page.svelte:52 | `text-white` | semantic UI color | text on primary/success/warning: should be text-on-primary / on-* token | none |
| R/(public)/showcases/shell/session/+page.svelte:59 | `text-white` | semantic UI color | text on primary/success/warning: should be text-on-primary / on-* token | none |
| R/(public)/showcases/toolkits/image-kit/_components/ApproveDialog.svelte:66 | `bg-black` | semantic UI color | modal scrim: should be one --color-scrim/overlay token (UnoCSS preset black, so quality:opacity does not see it) | none |
| R/(public)/showcases/toolkits/image-metadata/_components/MetadataApprovalDialog.svelte:46 | `bg-black` | semantic UI color | modal scrim: should be one --color-scrim/overlay token (UnoCSS preset black, so quality:opacity does not see it) | none |
| R/(public)/showcases/ui/components/_components/ContrastReadout.svelte:71 | `#000` | scientific/engineering data | legit: canvas measurement probe | none (route outside theme-bridge scope) |
| R/(public)/showcases/ui/components/_sections/ContentSection.svelte:234 | `color: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| R/(public)/showcases/ui/components/_sections/ElevationSection.svelte:422 | `oklch(0.88 0.015 240)` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/components/_sections/ElevationSection.svelte:423 | `oklch(0.35 0.06 210)` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/components/_sections/ElevationSection.svelte:424 | `oklch(0.45 0.02 260)` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/components/_sections/ElevationSection.svelte:425 | `oklch(1 0 0)` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/components/_sections/ElevationSection.svelte:426 | `oklch(0.42 0.27 290)` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/components/_sections/ElevationSection.svelte:427 | `oklch(0.9 0.01 240)` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/components/_sections/ElevationSection.svelte:428 | `oklch(0.94 0.008 240)` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/components/_sections/ElevationSection.svelte:429 | `oklch(1 0 0)` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte:11 | `fill='white'` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte:16 | `#1e3a8a` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte:16 | `#f59e0b` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte:21 | `#2563eb` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte:22 | `#16a34a` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte:23 | `#d97706` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte:24 | `#0891b2` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte:30 | `#7c3aed` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte:36 | `#be185d` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte:42 | `#065f46` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte:52 | `#9333ea` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| R/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte:53 | `#0f766e` | sample content/demo data | legit sample content (generated SVG slides / seed image / code snippet text) | none |
| R/(public)/showcases/ui/components/_sections/NavigationSection.svelte:137 | `rgb(0 0 0 / 0.06)` | component styling | literal shadow / dim: should be --shadow-* / scrim token | none |
| R/(public)/showcases/ui/decorative/ornaments/+page.svelte:695 | `color: white` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| R/(public)/showcases/ui/menus/_sections/OverflowSection.svelte:216 | `background: color-mix(in srgb, var(--color-primary) 85%, bla` | semantic UI color | white/black on colored surface: should be an on-* / thumb token | none |
| R/(public)/showcases/ui/tables/_sections/ObservatorySection.svelte:179 | `#0f1117` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/tables/_sections/ObservatorySection.svelte:180 | `#e4e7ec` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/tables/_sections/ObservatorySection.svelte:181 | `#8b8fa3` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/tables/_sections/ObservatorySection.svelte:182 | `#2a2d3a` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/tables/_sections/ObservatorySection.svelte:183 | `#1a1d28` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/(public)/showcases/ui/tables/_sections/ObservatorySection.svelte:184 | `#14161f` | application theme color | local token override block in a showcase: should be a named theme scope/data-theme preset | none |
| R/account/security/+page.svelte:603 | `background: white` | semantic UI color | QR code quiet-zone background: white is functionally required (scanner contrast); allowlist with reason | none |
| R/admin/feedback/+page.svelte:208 | `color: var(--color-on-primary, white` | semantic UI color | named-color fallback inside var(): token always defined; drop fallback | none |
| R/admin/mcp/+page.svelte:109 | `color='blue'` | visualization encoding | demo-state enum -> swatch mapping; should map enum to viz/palette tokens | none |
| R/admin/mcp/+page.svelte:110 | `oklch(0.55 0.18 260)` | visualization encoding | demo-state enum -> swatch mapping; should map enum to viz/palette tokens | none |
| R/admin/mcp/+page.svelte:112 | `color='red'` | visualization encoding | demo-state enum -> swatch mapping; should map enum to viz/palette tokens | none |
| R/admin/mcp/+page.svelte:113 | `oklch(0.55 0.2 25)` | visualization encoding | demo-state enum -> swatch mapping; should map enum to viz/palette tokens | none |
| R/admin/mcp/+page.svelte:115 | `color='green'` | visualization encoding | demo-state enum -> swatch mapping; should map enum to viz/palette tokens | none |
| R/admin/mcp/+page.svelte:116 | `oklch(0.6 0.16 150)` | visualization encoding | demo-state enum -> swatch mapping; should map enum to viz/palette tokens | none |
| R/admin/mcp/+page.svelte:118 | `color='yellow'` | visualization encoding | demo-state enum -> swatch mapping; should map enum to viz/palette tokens | none |
| R/admin/mcp/+page.svelte:119 | `oklch(0.85 0.15 95)` | visualization encoding | demo-state enum -> swatch mapping; should map enum to viz/palette tokens | none |
| R/admin/mcp/+page.svelte:121 | `color='orange'` | visualization encoding | demo-state enum -> swatch mapping; should map enum to viz/palette tokens | none |
| R/admin/mcp/+page.svelte:122 | `oklch(0.68 0.16 55)` | visualization encoding | demo-state enum -> swatch mapping; should map enum to viz/palette tokens | none |
| R/admin/mcp/+page.svelte:124 | `color='purple'` | visualization encoding | demo-state enum -> swatch mapping; should map enum to viz/palette tokens | none |
| R/admin/mcp/+page.svelte:125 | `oklch(0.5 0.18 300)` | visualization encoding | demo-state enum -> swatch mapping; should map enum to viz/palette tokens | none |
| R/admin/mcp/page.server.test.ts:21 | `color: 'blue` | test fixture | legit data | - |
| src/routes/manifest.webmanifest/+server.ts:37 | `#cfd9e1` | application theme color | should derive from the bg token / palette (PWA manifest cannot read CSS vars) | none |
| src/routes/manifest.webmanifest/+server.ts:38 | `#cfd9e1` | application theme color | should derive from the bg token / palette (PWA manifest cannot read CSS vars) | none |

### Excluded false positives (25)

| file:line | literal | reason |
|---|---|---|
| src/hooks.server.ts:698 | `#2188` | issue/invoice number, not a color |
| C/admin/ai/ToolTopologyView.svelte:118 | `#9631` | issue/invoice number, not a color |
| C/viz/_shared/theme-bridge.gate.test.ts:8 | `#3b82f6` | doc-comment example |
| L/dynamic-attributes/projection.test.ts:129 | `color: 'Olive'` | product variant name ("Olive"/"Black"), not a rendered color |
| L/server/ai/capabilities/compaction.ts:2 | `#9631` | issue/invoice number, not a color |
| L/server/ai/capabilities/completion.ts:4 | `#8544` | issue/invoice number, not a color |
| L/server/ai/chat-orchestrator.ts:314 | `#9631` | issue/invoice number, not a color |
| L/server/ai/chat-orchestrator.ts:1053 | `#9631` | issue/invoice number, not a color |
| L/server/ai/loop/compact.ts:2 | `#9631` | issue/invoice number, not a color |
| L/server/ai/policy/step-budget.ts:10 | `#9631` | issue/invoice number, not a color |
| L/server/auth/index.ts:21 | `#2252` | issue/invoice number, not a color |
| L/server/http/deadline.test.ts:116 | `#9785` | issue/invoice number, not a color |
| L/server/http/deadline.ts:25 | `#9785` | issue/invoice number, not a color |
| L/server/http/deadline.ts:117 | `#9785` | issue/invoice number, not a color |
| L/server/http/defer.ts:4 | `#9785` | issue/invoice number, not a color |
| L/server/pim/transform-recipe.test.ts:62 | `color: 'Black'` | product variant name ("Olive"/"Black"), not a rendered color |
| L/server/platform/after-response.test.ts:30 | `#9785` | issue/invoice number, not a color |
| L/server/platform/after-response.ts:17 | `#9785` | issue/invoice number, not a color |
| L/server/platform/hold-open.ts:13 | `#9785` | issue/invoice number, not a color |
| L/showcases/dynamic-attributes/product-catalog.test.ts:39 | `color: 'Olive'` | product variant name ("Olive"/"Black"), not a rendered color |
| L/styles/random/accent.ts:21 | `oklch(0.50 0.14 230)` | doc-comment example |
| L/styles/random/oklch.ts:8 | `oklch(0.55 0.18 260)` | doc-comment example |
| L/types/ai-tools.ts:155 | `#9631` | issue/invoice number, not a color |
| R/(public)/showcases/ui/menus/_sections/OverflowSection.svelte:21 | `#1042` | issue/invoice number, not a color |
| R/(public)/showcases/ui/menus/_sections/OverflowSection.svelte:38 | `#1042` | issue/invoice number, not a color |
