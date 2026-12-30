# Portable workspace

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Databases & Storage · **Tier:** deep · **Maturity (derived):** demonstrated · 8/10 invariants verified, 2 partial · **Risk:** high: the folder can be the only copy of a person's work, so a wrong saved, an unchecked overwrite or a missing backup hint loses it for good

People keep documents in a place they choose: a folder on their disk, one browser tab, or a service. Ordinary files with a small manifest, one storage contract behind every place, and an interface that says saved only after the storage confirmed it. Conflicts are shown, projects leave as a backup file or a compared copy, and no name, path or text goes to a server unasked.

**When to use:** Use when people should own their documents: work without an account or connection, open the files with other programs, and take a project elsewhere.

**Capabilities:** user-owned documents · local folder storage · portable project format · backup and restore · verified project copy · crash recovery of saves

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/portable-workspace)

**Needs:** conditional relational-db (when a service keeps workspaces too; a folder or a tab needs none)

## Avoid when

- Several people edit one document live, or a server must search or check it: keep it on the server
- Most visitors use phones, Firefox or Safari: there is no folder access, so all that is left is work in one tab with a download
- The files are uploads that belong to your application

## Alternatives

- **Server documents with a save queue (versioned-document-session)** — prefer when the server is the one place of truth and people work signed in
- **Browser-owned storage (IndexedDB, the origin private file system)** — prefer when the data may vanish with the site's data and nobody needs to open it in another program
- **Upload and download of single files** — prefer when people bring one file, change it and leave

## Docs

- `docs/blueprint/desk/portable-workspace.md` — Adoption: what to take, what to tell people, limits, recovery, and what was proven where ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/desk/portable-workspace.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/desk/portable-workspace.md))
- `docs/blueprint/desk/README.md` — Local mode, the reference application ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/desk/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/desk/README.md))
- `docs/blueprint/desk/workspace-audit.md` — What an application that was not built for this sends and stores ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/desk/workspace-audit.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/desk/workspace-audit.md))

## Code

- `src/lib/workspace/README.md` — The contract: format 1, promises, limits, refusal codes ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/README.md))
- `src/lib/workspace/storage.ts` — WorkspaceStorage: operations, capabilities, answers ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/storage.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/storage.ts))
- `src/lib/workspace/file-storage.ts` — Every rule about projects, history and recovery, on any WorkspaceFiles ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/file-storage.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/file-storage.ts))
- `src/lib/workspace/workspace-files.ts` — The few file operations to implement for a new place ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/workspace-files.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/workspace-files.ts))
- `src/lib/workspace/identity.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/identity.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/identity.ts))
- `src/lib/workspace/portable-path.ts` — Names that work on every system ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/portable-path.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/portable-path.ts))
- `src/lib/workspace/document-text.ts` — Text to bytes and back without a change ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/document-text.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/document-text.ts))
- `src/lib/workspace/manifest.ts` — Reading a manifest as untrusted input ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/manifest.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/manifest.ts))
- `src/lib/workspace/recovery-copy.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/recovery-copy.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/recovery-copy.ts))
- `src/lib/workspace/save-record.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/save-record.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/save-record.ts))
- `src/lib/workspace/replaced-text.ts` — Whether a save takes away text that a person would miss ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/replaced-text.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/replaced-text.ts))
- `src/lib/workspace/moved-files.ts` — Which new file is a missing document, renamed by another program ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/moved-files.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/moved-files.ts))
- `src/lib/workspace/save-state.ts` — What an interface may say about a document ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/save-state.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/save-state.ts))
- `src/lib/workspace/folder-connection.ts` — Choosing, creating, opening and reconnecting a folder ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/folder-connection.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/folder-connection.ts))
- `src/lib/workspace/program-folders.ts` — Folders and files that belong to programs and not to a person's work ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/program-folders.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/program-folders.ts))
- `src/lib/workspace/pictures.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/pictures.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/pictures.ts))
- `src/lib/workspace/folder-files.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/folder-files.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/folder-files.ts))
- `src/lib/workspace/folder-storage.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/folder-storage.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/folder-storage.ts))
- `src/lib/workspace/memory-storage.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/memory-storage.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/memory-storage.ts))
- `src/lib/workspace/tab-workspace.ts` — Where there is no folder access ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/tab-workspace.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/tab-workspace.ts))
- `src/lib/workspace/managed-storage.ts` — The same contract on a service, with safe repeats ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/managed-storage.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/managed-storage.ts))
- `src/lib/workspace/managed-storage.md` — What the service has to do; only a stand-in exists ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/managed-storage.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/managed-storage.md))
- `src/lib/workspace/stored-zip.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/stored-zip.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/stored-zip.ts))
- `src/lib/workspace/backup-manifest.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/backup-manifest.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/backup-manifest.ts))
- `src/lib/workspace/create-backup.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/create-backup.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/create-backup.ts))
- `src/lib/workspace/open-backup.ts` — Checks a backup as untrusted input, then only adds ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/open-backup.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/open-backup.ts))
- `src/lib/workspace/project-transfer.ts` — Disclosure, consent, copy, comparison ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/project-transfer.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/project-transfer.ts))
- `src/lib/workspace/storage-contract.fixture.ts` — describeWorkspaceStorage: run it against your own storage first ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/storage-contract.fixture.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/storage-contract.fixture.ts))
- `src/lib/workspace/storage-answers.fixture.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/storage-answers.fixture.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/storage-answers.fixture.ts))
- `src/lib/components/workspace/WorkspaceSetupDialog.svelte` — Says what can be lost before the browser's window opens ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/workspace/WorkspaceSetupDialog.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/workspace/WorkspaceSetupDialog.svelte))
- `src/lib/components/workspace/WorkspaceBackupDialog.svelte` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/workspace/WorkspaceBackupDialog.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/workspace/WorkspaceBackupDialog.svelte))
- `src/lib/utils/well-formed-text.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/utils/well-formed-text.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/utils/well-formed-text.ts))
- `tests/workspace-consumer/field-notes.ts` — A command-line program that reuses the contracts without the Desk ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/workspace-consumer/field-notes.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/workspace-consumer/field-notes.ts))
- `tests/workspace-consumer/disk-files.ts` — WorkspaceFiles on a disk, for Node ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/workspace-consumer/disk-files.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/workspace-consumer/disk-files.ts))
- `scripts/workspace/folder-access/README.md` — What each browser allows, observed or documented ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/workspace/folder-access/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/workspace/folder-access/README.md))
- `scripts/workspace/scenario/README.md` — One run in real Chrome windows, and what was not tried ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/workspace/scenario/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/workspace/scenario/README.md))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/workspace/memory-storage.test.ts` (3 selected test groups) — verifies (passed, current) · covers one-contract-every-place, no-silent-overwrite (partly), foreign-files-untouched (partly), codes-not-content (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/memory-storage.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/memory-storage.test.ts))
- unit-test `src/lib/workspace/folder-storage.test.ts` (4 selected test groups) — verifies (passed, current) · covers one-contract-every-place, foreign-files-untouched (partly), identity-before-writing (partly) · claims: On Android the folder storage reports that a save is not atomic. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/folder-storage.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/folder-storage.test.ts))
- unit-test `src/lib/workspace/managed-storage.test.ts` (18 selected test groups) — partially verifies (passed, current) · covers one-contract-every-place (partly) · claims: A save whose answer was lost is stored and counted once when it is repeated. The service is a stand-in in memory. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/managed-storage.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/managed-storage.test.ts))
- unit-test `src/lib/workspace/independent-consumer.test.ts` (2 selected test groups) — verifies (passed, current) · covers one-contract-every-place, ordinary-files (partly), foreign-files-untouched (partly), identity-before-writing (partly) · claims: A command-line program runs in an empty project that holds only its own files, the files this record and consented-remote-run cite, and Valibot. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/independent-consumer.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/independent-consumer.test.ts))
- unit-test `src/lib/workspace/folder-recovery.test.ts` (7 selected test groups) — partially verifies (passed, current) · covers interrupted-save-recoverable (partly), no-silent-overwrite (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/folder-recovery.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/folder-recovery.test.ts))
- unit-test `src/lib/workspace/folder-connection.test.ts` (3 selected test groups) — verifies (passed, current) · covers identity-before-writing (partly), foreign-files-untouched (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/folder-connection.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/folder-connection.test.ts))
- unit-test `src/lib/workspace/save-state.test.ts` (4 selected test groups) — verifies (passed, current) · covers saved-means-confirmed, no-silent-overwrite (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/save-state.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/save-state.test.ts))
- unit-test `src/lib/workspace/manifest.test.ts` (2 selected test groups) — verifies (passed, current) · covers untrusted-files (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/manifest.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/manifest.test.ts))
- unit-test `src/lib/workspace/portable-path.test.ts` (1 selected test group) — verifies (passed, current) · covers untrusted-files (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/portable-path.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/portable-path.test.ts))
- unit-test `src/lib/workspace/backup.test.ts` (4 selected test groups) — verifies (passed, current) · covers untrusted-files (partly), ordinary-files (partly) · claims: A restore only adds: a project that is there stays, and an interrupted restore leaves nothing listed. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/backup.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/backup.test.ts))
- unit-test `src/lib/workspace/tab-workspace.test.ts` (1 selected test group) — partially verifies (passed, current) · covers saved-means-confirmed (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/tab-workspace.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/tab-workspace.test.ts))
- unit-test `src/lib/workspace/project-transfer.test.ts` (7 selected test groups) — partially verifies (passed, current) · covers copy-compared-before-switch (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/workspace/project-transfer.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/workspace/project-transfer.test.ts))
- browser-test `tests/browser/desk-local.spec.ts` — verifies (passed, current) · covers codes-not-content (partly), saved-means-confirmed (partly), no-silent-overwrite (partly) · claims: The view fits a phone's width in English and German. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/desk-local.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/desk-local.spec.ts))
- browser-test `tests/browser/workspace-setup.spec.ts` — partially verifies (passed, current) · covers identity-before-writing (partly) · claims: The dialog says what can be lost before the folder window, goes on in a folder it was given before or forgets it, and works with the keyboard alone. The folder window itself is pretended. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/workspace-setup.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/workspace-setup.spec.ts))
- browser-test `tests/browser/workspace-backup.spec.ts` — supports claims only (passed, current; covers no invariant) · claims: A folder workspace goes into a fresh one byte for byte through a real download, and the dialog names what a backup leaves out. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/workspace-backup.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/workspace-backup.spec.ts))
- browser-test `tests/browser/project-transfer.spec.ts` — partially verifies (passed, current) · covers copy-compared-before-switch (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/project-transfer.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/project-transfer.spec.ts))
- browser-test `tests/browser/workspace-controls.spec.ts` — partially verifies (passed, current) · covers copy-compared-before-switch (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/workspace-controls.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/workspace-controls.spec.ts))

## Proof

- [`/showcases/desk`](https://www.v10r.dev/showcases/desk) — This device, in the bar above the Desk, opens Local mode

## Invariants

- `saved-means-confirmed` [verified] The interface says saved only after the storage confirmed exactly this text, and never where the storage ends with the page.
- `no-silent-overwrite` [verified] A save names the revision it started from. If the document is at another one, nothing changes and the person sees both texts and chooses. A folder can check only just before it writes, and says so.
- `interrupted-save-recoverable` [partially verified] Where files are replaced whole, a save that is cut off leaves the old or the new document whole. It is found afterwards, and nothing is put back unasked.
- `ordinary-files` [verified] Documents are ordinary files under their own names. Without the manifest every document can still be read by any program.
- `untrusted-files` [verified] Manifests and backup files are untrusted input: read whole and checked, or refused with one code before anything is written. No path leads out of the workspace.
- `foreign-files-untouched` [verified] A file or folder the workspace did not make is never opened, changed or deleted unless the person adopts it.
- `identity-before-writing` [verified] The workspace's identity is checked before writing. A moved, replaced or withdrawn folder is refused as lost, never written to.
- `copy-compared-before-switch` [partially verified] A project is copied to another place after consent, all or nothing, and read back. Only an equal copy may be opened in place of the source, which is never changed.
- `codes-not-content` [verified] Refusals carry codes, never a path, name or text. Working in a folder sends no document content or name to a server.
- `one-contract-every-place` [verified] Every storage passes the same suite and names what it cannot do. A missing ability is refused, never replaced by browser storage.

## Emulation notes

- Run describeWorkspaceStorage against your storage before you build an interface on it; it names every promise as a test.
- Test for showDirectoryPicker, never for a browser's name. Without it offer the tab workspace, and say all the time that nothing is stored.
- One text must fit a closed window, a refused question and a forbidden folder, because the browser reports all three alike.
- Say before the first folder window that the folder is the only copy and that backing it up is the person's job.
- Read the file again after close() before you say saved. A handle is a path: another folder at the same place still reads as granted.
- Text fields change line ends and hide a byte order mark. Give them autocomplete="off", or Chrome writes their text into its profile.
- Keep the documents out of layouts, telemetry, addresses and assistant context. Look for every lane that already copies them before you add a folder.
- Proven in Chrome on Linux only. Windows, macOS, phones, Safari, power loss and synchronized folders were not tried, and no real service took part.

## Relationships

**References (context only, never a step)**

- [Consented remote run](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/consented-remote-run.md) — Where work on these documents runs is a second, separate choice.
- [Versioned document session](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/versioned-document-session.md) — The same conflict rule where the server owns the document.
- [Object storage adapter](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/object-storage-adapter.md) — One way to hold the files of a service that keeps workspaces.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/component-system.md) — UI records are built from the layered component system (component-first).

**Referenced by**

- [Desk workspace](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/desk-workspace.md)
- [Consented remote run](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/consented-remote-run.md)


---

_Machine-readable record: `portable-workspace` in `pattern-library/registry.json`._
