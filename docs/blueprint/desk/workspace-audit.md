---
draft: true
---

# Desk persistence and privacy audit

Piece AW-01 (#598) of the Adaptive Workspace program (#597), read at `55efeb5c`; the update row in §4 follows `aebd04f7`. It records where
the Desk keeps and sends a person's work today, what would leak once a workspace lives in a local
folder, and the fewest seams that prevent it. It changes no runtime code.

Evidence marks: **B** seen in Chromium against the production build, with a mocked account and
mocked server answers; **C** read from the code, not exercised. Paths are under
`src/lib/components/desk/` unless they start with `src/`.

## 1. The three paths

| Step | Guest | Signed in | Local (required) |
|---|---|---|---|
| Explorer | None; three fixed panels | Reads six endpoints: `/api/desk/files`, `/api/desk/folders`, and `posts`, `post-folders`, `assets`, `asset-folders` under `/api/blog/`; each action calls a fixed route (C) | Workspace only |
| Open and read | `localStorage` `desk-guest:notes`, `:sheet` (B) | `GET /api/desk/files/[id]` (C) | Workspace only |
| Save | `localStorage`, 400 ms after typing (B) | Sheet and record: `PUT /api/desk/files/[id]` with `expectedVersion`; each overwrite keeps the old text in `desk.file_revision` for 90 days. Blog post: manual `POST …/revisions`, no version check (C) | Workspace only; "saved" after the write completes |
| Recovery | The same keys | Full text in `localStorage`: `v10r:spreadsheet-draft:…`, `v10r:record-draft:…`. Blog text in memory only (C) | Workspace only, or none, said openly |
| Layout | `desk-guest:layout`, `desk-guest:desk-workspaces` (B) | `desk-layout:<user>` and `/api/desk/workspaces/*`, both with file names and ids (B) | Opaque references in the browser; names in the workspace; nothing on the server |
| Preview | Rendered in the page (C) | Desk Markdown: in the page. Blog editor: whole unsaved text to `/api/blog/preview` 300 ms after each pause (C) | Rendered in the page |
| Assistant | None | `/api/ai/deskbot`, see L1 (B) | Nothing without an explicit transfer |
| Telemetry | One token confirmation request (B) | With consent, to `/api/analytics/journey/collect`: command labels (B), errors and element ids (C) | Stable command ids only |
| Account | None | Preferences on the server; `/account/data` reports Desk counts, not device storage (C) | Generic preferences only; no project registry |

In the guest run no request carried typed text. The guest path is the nearest existing model for
local work, but it stores content in the browser, which local mode may not do.

## 2. Leaks

Ordered by what they would expose of a local workspace. L1 to L4 also affect today's signed-in Desk.

- **L1. The assistant receives more than was pinned (B).** The focused panel is included without a
  choice (`desk-context.state.svelte.ts`). Explorer registers its whole tree, so a first message
  with nothing pinned sent every file name and id. `deskLayout` (`panels/bot/ChatPanel.svelte`)
  adds up to 20 open panel names each turn, and the active workspace name goes along (C). Focused
  editors add live unsaved text, and `ai.turn.blocks` keeps the assembled prompt for 30 days (C).
- **L2. File names reach analytics (B).** `compose-menus.ts` builds "Switch to" plus the file name,
  and `DockLeafMenu.svelte` sends that label as the command, although the telemetry contract calls
  commands a closed vocabulary. `DockMobileCommandsDrawer.svelte` does the same (C). Rows live 180
  days in `analytics.user_events` (C).
- **L3. The layout is a list of file names (B).** A panel stores `label` and `meta.fileId`; both go to
  `localStorage` and the server workspace. `closePanel` keeps the definition, so closed files remain
  listed. The server accepts the layout as opaque JSON and cannot filter it (C).
- **L4. Error text is sent as it is (C).** Uncaught errors send up to 200 characters of message. A
  storage adapter that names a file in an error would leak that name.
- **L5. Drafts are a silent browser copy (C).** Sheet and record autosave write the full content to
  `localStorage` before any save. Reused unchanged, this breaks the program's rule against fallback.
- **L6. Preview posts the document (C).** Any local Markdown routed through the blog preview leaves
  the device while the preview panel is open.
- **L7. Addresses carry ids (C).** `?open`, `?panel` and `?post` are removed after use, but reach the
  server on a full load. A local id must not be a path or a name.
- **L8. Pinning copies content (C).** "Pin to AI Context" puts file text into the retrieval index.
  A local entry must not offer it.

## 3. Loss risks that local mode would inherit

- Sign-out answers `Clear-Site-Data: "storage"` (`src/hooks.server.ts`). Per that header's
  definition it clears IndexedDB too, so a remembered folder handle would go and the folder would
  have to be chosen again. Files in the folder are unaffected. Not exercised here.
- `src/lib/state/unsaved-work.ts` counts sheets and records by user id. It knows neither unsaved
  blog text nor work without an account (C).
- An application update now waits for tabs with unsaved input (#582, landed during this audit). It
  learns that only from an editor that cancels `beforeunload`, or from an edited field still on the
  page. A local save still being written to a folder is neither until its editor cancels too (C).
- Guest saves have no error path: with storage refusing writes, typing raised an uncaught error and
  showed no message (B). Closing the page inside 400 ms can lose the last edit (C).
- HTML and data are never cached by the service worker, so the Desk does not open offline (C). #611.

## 4. What to reuse

| Existing part | Use | Gap for local work |
|---|---|---|
| `AttributeRecordStore`, `src/lib/dynamic-attributes/stores.ts` | The contract: load, save against a version, conflict changes nothing | One type; the version is a number, a file needs an opaque revision |
| `src/lib/state/document-autosave.ts` | Save, conflict and retry logic with injected load, save and drafts | #581 is changing its conflict retry; build on its result |
| `src/lib/state/document-drafts.ts` | One slot per writer, and #587's rule that "kept" is claimed only while storage holds it | Storage is synchronous; a folder is not |
| `ExplorerNode`, `panels/explorer/node.ts` and `adapters/` | Tree, selection, menus, capability flags | Loading and actions are bound to API routes |
| Spreadsheet, record and Markdown panels | Rendering and editing | Each reaches its own HTTP calls |
| `renderMarkdown` (guest and Desk Markdown) | Local preview | None found |
| `src/lib/components/shell/reload-readiness.ts` (#582) | One answer to "may this page reload?" | A workspace has to cancel `beforeunload` until its write completes |
| #590 recovery scenario | Browser proof of draft, conflict, sign-out and update together | Queued; add a local case after it lands |

The blog editor is not a good first local editor: no version check, no draft, remote preview.

## 5. Minimum seams

1. **Workspace files.** List, create, rename, move, delete, plus capabilities. Explorer consumes
   this; today's endpoints become one implementation and a folder another.
2. **Document store.** `load` and `save(content, expectedRevision)` returning saved, conflict or
   failed, with an opaque revision. Generalizes `AttributeRecordStore`; feeds the autosave engine.
3. **Recovery store.** Asynchronous, supplied by the workspace. Without one, recovery is reported as
   unavailable; it never falls back to `localStorage`.
4. **Panel reference.** Layout stores an opaque id and panel type; the workspace supplies the name
   when drawing. A local panel is left out of the server workspace. Closes L3 and L7.
5. **Disclosure gate.** Each panel declares whether its content may leave the device, default no. The
   context registry, `deskLayout`, pinning and preview all ask it, so an adapter cannot forget one.
   Closes L1, L6 and L8 for local work.
6. **Command identity.** Telemetry sends a fixed command id, never a label; workspace errors carry a
   code, never a name. Closes L2 and L4.
7. **Unsaved-work participant.** The workspace reports pending writes to sign-out and holds
   `beforeunload` until they complete, without needing a user id.

Storage location, execution and AI choice stay separate values: choosing a folder does not choose a
model or a place to compute. Seams 1 to 3 belong in the workspace contracts (#601); 4 to 7 are Desk
wiring for the pieces that own those files.

## 6. Checks the later pieces can apply

With distinct marker strings in a file name, a cell and a paragraph of a disposable workspace:
open, edit, save, preview, switch panels, message the assistant, throw an error, sign out. Then no
request body, address, `localStorage`, `sessionStorage` or IndexedDB record contains a marker, and
ordinary editing makes no server call at all.

## 7. Limits

The browser run covered guest editing, refused guest storage, and signed-in Explorer, one assistant
message, menu telemetry and the layout. No database, real account or AI provider took part. Real
folders, Firefox, Safari and phones were not tried; #599 covers folder access. Everything marked C
could behave differently when run.
