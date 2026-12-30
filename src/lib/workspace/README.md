# Portable workspace contracts

What a person's own workspace is, whatever keeps it: a folder they chose, a managed service, or one browser tab.
Pieces #601 to #614 of Adaptive Workspace & Resources (#597). It rests on what was found about
[the Desk](../../../docs/blueprint/desk/workspace-audit.md), [folder access](../../../scripts/workspace/folder-access/README.md)
and [storage formats](../../../scripts/perf/workspace-storage/README.md).

**State.** Contracts, their [files](#the-files), a storage in memory, one in a folder the person chooses with the dialog that sets it up
([`WorkspaceSetupDialog.svelte`](../components/workspace/WorkspaceSetupDialog.svelte)), a
[managed storage](managed-storage.md) with a stand-in service, a first job, indexing documents for search, backup files
with their dialog ([`WorkspaceBackupDialog.svelte`](../components/workspace/WorkspaceBackupDialog.svelte)), and copying a
project between two of these places. The Desk uses the folder, the tab workspace and the backups in its
[Local mode](../../../docs/blueprint/desk/README.md#local-a-folder-on-this-device). The [workspace controls](#what-a-person-can-see-and-change) show all of it in one panel, also
without an account. The only remote services are stand-ins. [One run through all of it](../../../scripts/workspace/scenario/README.md) says what was proven and what was not tried.
Nothing here imports the Desk, Svelte or the network. Two files use browser storage: `remembered-folders.ts` for a
reference to the folder and two dates, never for anything in it, and `execution-preference.ts` for one choice.

To use this in another application, start with the [adoption guide](../../../docs/blueprint/desk/portable-workspace.md) and the catalog
records `portable-workspace` and `consented-remote-run`. A [command-line program](../../../tests/workspace-consumer/field-notes.ts)
already does; `independent-consumer.test.ts` runs it in an empty project with only the files those records name.

A *portable workspace* is not the Desk's `Workspace`, which is a saved panel layout.

| File | Owns |
|---|---|
| `identity.ts` | Identities of workspaces, projects, documents, assets and writers; the opaque `RevisionToken` |
| `portable-path.ts` | Which names are safe on every system, and which cannot exist together |
| `document-text.ts` | Text to bytes and back without a change |
| `manifest.ts` | The two manifest files: reading, checking, migrating, writing |
| `recovery-copy.ts` | The stored form of unsaved text |
| `save-record.ts` | The stored form of the last save that was begun |
| `replaced-text.ts` | Whether a save takes away text that a person would miss |
| `moved-files.ts` | Which unlisted file is a missing document or asset, renamed or moved by another program |
| `storage.ts` | `WorkspaceStorage`, the contract every storage implements, with its capabilities and refusals |
| `save-state.ts` | What an editor may say about a document: saved, unsaved, failed, unconfirmed, conflict |
| `resource-policy.ts` | What is included, used and left, and whether a use fits |
| `execution-policy.ts` | Where a job runs, and what a person agreed to |
| `document-index.ts` | Which documents contain which words, in memory only |
| `document-indexer.ts` | Building that index on the page or in a worker |
| `index-project.ts` | The local job: limits, progress, cancelling |
| `remote-run.ts` | The only way to a remote service: question, consent, one request |
| `simulated-remote.ts` | A service played in memory, with example figures |
| `workspace-files.ts` | `WorkspaceFiles`, the few file operations the format needs |
| `file-storage.ts` | The format on any `WorkspaceFiles`: every rule about projects, documents, history and recovery |
| `memory-storage.ts` | Files in memory, for tests and work that lasts as long as the tab |
| `folder-files.ts`, `folder-storage.ts` | Files in a chosen folder, and what such a storage can promise |
| `folder-connection.ts` | Choosing, creating, using, naming, opening and reconnecting a folder, before a storage exists |
| `last-opened.ts` | Which project and documents were open, noted in the folder itself |
| `remembered-folders.ts` | The folders a person asked this browser to remember |
| `stored-zip.ts` | Writing a ZIP without compression, and reading only such a ZIP |
| `backup-manifest.ts` | `backup.json`, the list inside a backup file |
| `create-backup.ts` | Projects of any storage into one backup file |
| `open-backup.ts` | Checking a backup file as untrusted input, and restoring a project from it |
| `tab-workspace.ts` | A workspace in memory that knows whether something in it is in no file yet |
| `loose-files.ts` | Files from elsewhere into a project, and one document as a file |
| `dropped-files.ts` | What was dropped or pasted in a browser, with everything in dropped folders |
| `pictures.ts` | Which files are pictures, and their media types |
| `program-folders.ts` | Folders and files that belong to programs, such as `node_modules`, and are left out |
| `start-download.ts` | Handing a file to the browser, under a name that says nothing about its content |
| `project-transfer.ts` | Copying one project from any storage to any other: disclosure, consent, copy, comparison |
| `document-links.ts` | The relative links of a Markdown document, where they lead, and the same text after a move |
| `managed-storage.ts` | `WorkspaceStorage` on a service: the calls, repeating them safely, reading use |
| `managed-reference.ts` | A stand-in for that service, in memory, for tests and examples |
| `resource-account.ts` | Counting use against configured allowances, each request once |
| `workspace-session.ts` | What the controls need of whoever holds the open workspace |
| `workspace-sizes.ts` | Adding up what a workspace takes, and naming its large files |
| `execution-preference.ts` | Whether a service may be offered at all; `never` unless the person allowed it |
| `example-service.ts` | A cloud played in the tab's memory, with invented allowances in one place |
| `storage-contract.fixture.ts` | The test suite every storage has to pass |

## The parts

- A **workspace** holds projects. It has an identity, so a page that reconnects can tell whether the folder at that place is still the same one.
- A **project** is the unit that travels. Its folder contains everything it needs and refers to nothing outside.
- A **document** is text a person edits. It has revisions.
- An **asset** is a file of any kind that is never edited here. What another program made of it is refused as `damaged` until `adoptAsset` takes it under the same identity.

The caller makes every identity (`newDocumentId()`), not the storage. A copy to another storage therefore keeps identities,
and a repeated request is refused as `identity-taken` instead of creating a second document.
An identity is not a secret and says nothing about the content. Addresses, layouts and logs may hold it, never a path or a name.

## The files

```
workspace.json                                   kind, format, id, name
.workspace/last-opened.json                      the project and documents that were open
projects/<folder>/project.json                   kind, format, id, name, documents, assets
projects/<folder>/<path>                         the documents and assets, as ordinary files
projects/<folder>/.workspace/history/<document id>/<revision>.txt
projects/<folder>/.workspace/recovery/<document id>/<writer>.json
projects/<folder>/.workspace/saves/<document id>/last.json      text of the last save that was begun
projects/<folder>/.workspace/deleted/<time>-<document id>/<path>   a deleted document
projects/<folder>/.workspace/deleted/<time>-asset_<id>/<path>      a deleted asset
projects/<folder>/.workspace/project.json                       copy of the list of files
projects/<folder>/.workspace/project.format-<n>.json            the list before an upgrade
projects/<folder>/.workspace/project.damaged.json               the list that a restored one replaced
```

```json
{
	"kind": "portable-project",
	"format": 1,
	"id": "5f0c…",
	"name": "Budget 2027",
	"documents": [{ "id": "b1d2…", "path": "notes/plan.md" }],
	"assets": [{ "id": "77aa…", "path": "images/chart.png", "bytes": 48210, "sha256": "9c1e…" }]
}
```

- **The files are the content; `project.json` holds only their identities.** Without it every document can still be read by any program. Its identities are then lost, not its text.
- **`workspace.json` lists no projects.** They are found by looking in `projects/`, so a project folder can be copied in or taken out by hand. Two folders with one project identity are reported once, as `duplicate-project` with the names of both folders. Both can be read and neither is written, because nobody can tell which is meant, until `separateProject` gives one of them an identity of its own.
- **A folder that held documents before** can become a workspace with one project: then `project.json` lies beside `workspace.json`, and no file moves.
- **The folder name is for people.** Renaming a project or a workspace changes `name` only.
- **`.workspace/` holds helpers.** Deleting it loses history, recovery copies and what was deleted, never a listed document. An adapter may add a listing or a search copy there; both must be rebuildable.
- **Links between documents** are ordinary relative links in their text, so they work in other programs. The manifest does not repeat them.
- **No settings travel.** Permission to run something remotely, consent and allowances are not in the format, so a project from somebody else cannot bring them along.

### Names

`pathProblem` accepts only paths that work on Windows, macOS, Linux and in Chromium's folder access: relative, no hidden or
device names, no control or direction characters, Unicode in NFC, at most 200 bytes per part and 480 in all.
Two paths that differ only in case or Unicode form collide, also on a system that could tell them apart.
macOS hands out names in decomposed Unicode. A file from there is found, listed in NFC and never reported as unusable.
A document ends in `.md`, `.txt`, `.csv`, `.json` or `.jsonl`: Chromium saves these without asking a server. Assets may end
in anything else that is safe, and for some of those Chromium does ask.

### Validation

A manifest is untrusted input. Reading one either gives a complete, checked manifest or a single code: `too-large`, `not-json`,
`wrong-kind`, `newer-format`, `no-migration`, `invalid-shape`, `repeated-identity`, `colliding-paths`.
Nothing is repaired or skipped silently, and an unknown field is refused, because writing the file back would lose it.

### Migration

`format` counts the shapes of a file. Any change to a shape, an added field too, is a new format.

1. A reader migrates one format at a time, in memory, and reports where it started (`migratedFrom`).
2. A `newer-format` is shown and never written.
3. Reading upgrades nothing on the disk. The first change of the list keeps the old file as `.workspace/project.format-<n>.json`, then writes the new one. If either write fails, the old file stays in place and the next change tries again.

`project.json` is at format 1. `workspace.json` is at format 2, which added `name`; a workspace of format 1 goes by the name of
its folder until the person gives it one. The three points are tested with made-up older shapes too.

## What a storage promises

`describeWorkspaceStorage` in `storage-contract.fixture.ts` tests these for any storage. A new one runs it with its own `open`.

1. **`done` means finished.** For a folder that is when `close()` answered, not when `write()` did.
2. **A save names the revision it started from.** If the document is at another one, the answer is `conflict` and nothing changes. The token is compared, never read. Text that returns to an earlier state still gets a new token.
3. **A refusal says what happened to the data.** `unchanged`, or `unknown` when the write may have landed.
4. **A refusal is a code.** No path, name, text or system message goes into it.
5. **What is not supported is refused** as `unsupported` and listed as absent in `capabilities.operations`, so an interface can leave it out beforehand.
6. **Files it did not list are only named**, never changed or deleted, until the person adopts one. Only `findMoved` reads some of them, and only those as large as a file that is missing.
7. **Text comes back exactly**, with its line ends and byte order mark. Text that UTF-8 cannot carry is refused rather than altered. So read bytes through `decodeDocumentText`: the browser's own `File.text()` drops the mark and replaces what it cannot read.

Four capabilities have to be told to people honestly:

| Capability | Values | Consequence |
|---|---|---|
| `lasting` | `stored`, `tab` | In a tab the word "saved" is never used |
| `replacement` | `atomic`, `none` | With `none`, as documented for Chrome on Android, an interrupted save can damage the document |
| `staleWriters` | `enforced`, `checked` | A folder can only check just before it writes; another program can still get in between |
| `operations` | a set | History and recovery may not exist; say so instead of using browser storage |

### Several files at once

A folder cannot change two files together. The order makes every stopping point harmless:

| Step | Order | Left behind if interrupted |
|---|---|---|
| Place a whole project | every file, copy of the manifest, manifest. Of a document, first its earlier texts, oldest first | files that are no project, or a project `restoreProject` completes |
| Create, add an asset | file, copy of the manifest, manifest | an unlisted file |
| Save | earlier text into history, new text into the save record, the document, then old revisions go | the old document, with the new text in the record |
| Move | new file, manifest, then remove the old file | an unlisted copy |
| Delete | copy among the deleted, manifest, then file | an unlisted file |

A move that changes only case must be a rename of the file. Writing the new name and removing the old one would delete
the document on a disk that ignores case.

### Finding out what a save left behind

`checkDocument` compares the document with the save record. It changes nothing and decides nothing.

| State | What happened | What a page can offer |
|---|---|---|
| `as-saved` | The document is what the last save wrote | |
| `save-unfinished` | The last save never reached the document | the stored text, or `lastSave` |
| `differs` | Another program changed it. With `replacement: 'none'` it can also be a save that was cut off | both texts, side by side |
| `damaged`, `missing` | It is no text, or its file is gone | `restoreDocument` with `lastSave` or an earlier revision |
| `no-record` | Not saved since it was created or adopted, or `.workspace/` was deleted | |

- **Nothing is put back unasked.** The person chooses. While the document can be read, the choice goes through `saveDocument` and its revision, and `restoreDocument` refuses with `conflict`.
- **Keeping the stored text** after `save-unfinished` or `differs` means saving that text once more. That settles the record.
- **What is replaced is kept**, a damaged file too: it becomes an earlier revision that reads as `damaged`.
- **A damaged or lost `project.json`** is reported by `projects()` with the project it was, if the copy can be read. `restoreProject` puts the list back. A file in a newer format is never replaced.
- **`workspace.json`** has no copy. It changes only when the workspace gets another name.

### Limits of history

A document keeps at most ten earlier revisions and 20 MB in a folder, and always the text that the last save replaced, even
if that is larger or carries an old date. Clearing old revisions comes after the save, and a failure there does not turn a
finished save into a refused one. Every storage names its two limits in `capabilities`. The save record adds one more copy of the text. Recovery copies are never cleared by the
storage, because they may be the only copy; the editor drops its own.

Saves close together share one earlier revision (`historyApartMs`, five minutes in a folder), so an editor can save seconds
after the last key without using up the ten. A save that takes away more than a third of the text, or more than 200
characters of it, always leaves the text behind: deleting everything by mistake is saved as quickly as anything else.
Words that only moved do not count. An empty text is never kept. A save that names `keepReplaced`, as restoring an earlier version does, always
keeps what it replaces.

A deleted file stays 30 days, at most 100 of them per project, with its identity, and a document with its earlier
revisions. `undeleteDocument` and `undeleteAsset` bring it back under its own path or another one.

## A folder on the person's disk

`folder-connection.ts` turns a folder into a storage or into one code that says why not. Before the browser's own window
opens, the dialog says that the folder holds the only copy, that backing it up is the person's job, and how far the
permission reaches.

| Way in | What it does | What it leaves alone |
|---|---|---|
| Create inside a chosen folder | Adds a folder named after the workspace, or the same with a number when that name holds something else | Everything beside it. It looks for `workspace.json` and for its own folder name, and lists nothing else |
| Create in a folder made for it | Uses the chosen folder itself | A folder that holds anything is refused, by names only |
| Use a folder with documents | Says how many files would be listed and how many stay outside, then adds `workspace.json` and one `project.json` | Every file, its name and its place |
| Open | Finds `workspace.json` in the folder or in the only workspace directly inside it; opens a writer and drops it to see that saving is possible | Writes nothing |
| Reconnect | Asks for access again, then compares the identity in the folder with the remembered one | A moved, emptied or replaced folder is refused before anything is written |

- **Creating writes `workspace.json` and reads it back.** If that fails, the file and the folder it made are removed again.
- **The chosen parent folder is not kept.** The connection and the remembered entry hold the workspace folder only. The
  browser's permission is wider: Chrome keeps it for the parent, and lists the parent again when it asks on a later visit.
  Only a folder made for the workspace avoids that, so the dialog offers it.
- **Remembering is a question after the first save**, once, and off until the person agrees. One IndexedDB entry holds the handle, the workspace's identity and a
  date. Clearing site data, which signing out also does, removes the entry and leaves the folder as it is.
- **Every operation checks the identity first.** A handle is a path, and access can still read `granted` for another
  folder at the same place. If the identity is gone or different, the answer is `access-lost`.
- **`cancelled` covers three things**, because the browser gives one answer for a closed window, a refused question and a
  place it does not allow.
- **A revision token** is the file's time and a hash of its content. If a disk records two saves at one time and the text
  returned to an earlier state, both states share a token. Their text is the same.

`folder-storage.test.ts` runs the contract on a pretend disk, with and without regard for case. The real windows, a real
folder, withdrawn access, a browser restart and a moved folder run in
[`setup-dialog/probe.ts`](../../../scripts/workspace/setup-dialog/probe.ts) (Chrome 159 on Linux, 27 December 2026):

```bash
bun run dev   # in another terminal, with a .env
node --experimental-strip-types scripts/workspace/setup-dialog/probe.ts --shots <directory>
```

### Saving there

- **Finished means read back.** After `close()` the file is read again. If it holds anything else, the answer is `unknown`, not `done`.
- **Tabs take turns.** Every tab and worker of this site waits for one [Web Lock](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) named after the workspace's identity, so two tabs never mix their changes and the later one gets a clear `conflict`. The browser ends the turn of a tab that closes or crashes.
- **Other programs cannot be asked to wait.** The new text is written beside the document first, and the document is compared once more just before it is replaced. A few milliseconds remain. A change that falls exactly there is replaced without a trace, which is why `staleWriters` says `checked`.
- **Deleting and moving compare once more too.** If the file changed meanwhile, it stays as an unlisted file.

`folder-recovery.test.ts` ends the page after every single change to a pretend disk, with whole and with torn writes, and
opens the folder again. [`folder-saves/probe.ts`](../../../scripts/workspace/folder-saves/probe.ts) does the following in a
real folder (Chrome 159 on Linux, 27 December 2026):

| Tried | Seen |
|---|---|
| Two tabs save the same document at once, 20 times | One save won each time, the other was a `conflict` |
| Another program writes at a moment spread over a save of 1.8 MB, 80 times | 45 conflicts, 32 times its text came last, 3 times its text was lost in the last milliseconds |
| Browser killed while saving, 14 times | Each document whole, never older than the last save called done; 4 times the next text was in the record |
| Disk full at the record, then at the document | `no-space`, `unchanged`, the old text in place |
| Document and `project.json` damaged between visits | Both came back on request |

```bash
node --experimental-strip-types scripts/workspace/folder-saves/probe.ts
```

Not tried: Windows, macOS, phones, synchronized folders, network drives, power loss. The browser does not say whether the
disk itself has finished, so after a power cut a save that was called done can be missing or damaged. On Android the
storage reports `replacement: 'none'`, and the dialog says that an interrupted save can damage a file; the torn writes were
only played on the pretend disk. A killed browser can leave a `.crswap` file with private text beside the document (2 after
14 kills). The storage ignores it and does not delete it.

## Backup files

A backup is one file that holds projects and needs nothing else to be read. `createBackup` makes it from any storage,
`openBackup` checks it, `restoreFromBackup` adds one project from it to any storage that supports `place-project`.

**Earlier versions are not a backup.** History, the save record and recovery copies lie in the same folder as the documents
and are lost with it. They undo a mistake. A backup file helps only once the person has put it on another disk or device,
which no page can check, so the dialog says it.

| | Earlier versions | Backup file |
|---|---|---|
| Where | `.workspace/` in the project | A file the person keeps |
| Made | By each save | When the person asks |
| Holds | The last ten texts of one document | The saved state of all documents and assets, no history |
| Helps against | A wrong edit, an interrupted save | A lost or damaged folder, changing the browser or device |

### The file

```
projects/<folder>/project.json      as in format 1
projects/<folder>/<path>            the documents and assets
backup.json                         kind, format, createdAt, projects, projectsLeftOut, files
```

`backup.json` has the path, size and SHA-256 of every other file, and per project how many files could not be read when it
was made. The file is an ordinary ZIP **without compression**. That costs space, but opening it can never unpack to more than
its own size, and each file is read alone, so neither making nor opening one holds all of it in memory. Any ZIP program
unpacks it to ordinary files, and an unpacked project folder can be put into `projects/` by hand.

- **What is left out is said.** Missing, damaged or too large files are named, unsaved texts, unlisted files and unreadable projects counted. Losing access refuses the whole backup.
- **Each document is as it was when it was read.** Two documents changed at the same moment may be one save apart.
- **Limits.** 2 GB, 60,000 files, 100 MB for one file; in a tab 200 MB, 20,000 files and 50 MB.
- **The file name holds only date and time.** A page's own requests stay at zero, but a browser may ask its maker about a downloaded ZIP and mention the name.

### Opening one

A chosen file is untrusted input. All of this is checked before anything is written, and each refusal is one code:

| Code | Found |
|---|---|
| `not-a-backup` | No ZIP, or one without `backup.json` |
| `damaged` | Cut off, a wrong digest, a file too many or too few, two files on the same bytes, a list that does not fit |
| `repacked` | Compressed or encrypted by another program |
| `unsafe-path` | A name that leaves its project, is hidden or reserved, or cannot exist on every system |
| `too-large` | Over a limit, known from the sizes before the content is read |
| `newer-format` | Made by a newer version. Older formats migrate in memory like the manifests |

The digests show that a file is whole. They do not show who made it.

### Restoring

- **Only ever adds.** A project that is already there, also as a damaged one, is refused as `identity-taken` and stays as it is. On request the backup becomes a second project with a new identity and name.
- **All or nothing.** `placeProject` writes the files into a folder of its own and `project.json` last. Refused or cancelled, it removes them again. If the page ends on the way, the leftover folder is no project, and restoring again uses another name.
- **Files are compared once more** with their digest while they are written, in case the backup file changed after the check.
- **Identities stay the same**, so links and references still fit. History starts new.

`backup.test.ts` makes the round trip from a folder to a fresh one and to a tab, ends the page after every change to a
pretend disk, and tries the refusals above. `workspace-backup.spec.ts` does it in Chromium with real downloads.

## Copying a project to another place

`project-transfer.ts` copies one project between any two storages, in either direction. `prepareTransfer` reads it and says
what a copy would hold; `run` copies after consent and compares.

```ts
const prepared = await prepareTransfer({ project, from, to });
if (prepared.status === 'prepared') {
	const consent = (await personAgrees(prepared.disclosure)) ? consentToTransfer(prepared.disclosure) : null;
	const outcome = await prepared.run(consent, { signal, onProgress });
	if (outcome.status === 'verified') openInstead(to, outcome.project);
}
```

1. **Read.** Every document, asset and earlier revision is read once and its digest kept, so a large project does not have to fit into memory. The destination is only looked at.
2. **Disclose.** Both places, bytes, room, how many earlier revisions fit, and everything that stays behind: unreadable or too large files, unlisted files, unsaved texts, and links that will find nothing in the copy. The disclosure holds paths, so it is shown and never logged.
3. **Agree.** Consent covers one disclosure and the content behind it. Content that changed since is not sent.
4. **Copy.** The room is checked again, then `placeProject` writes all or nothing. Before the project is listed, the source is compared once more.
5. **Compare.** The copy is read back from the destination: name, identities, paths, every text, asset and earlier revision. Then the source is compared a last time.

**Only `verified` allows a page to open the copy in place of the source.** Every other outcome says with `copy` whether something is there:

| Outcome | What happened | Next |
|---|---|---|
| `verified` | The copy is equal and the source still is what was copied | |
| `source-changed` | Somebody saved meanwhile. With `copy: 'there'` the copy has the earlier state | prepare again |
| `not-verified` | The destination lists something other than what it was given | stay with the source |
| `refused` | A code, and which side it came from | depends on the code |
| `cancelled`, `not-agreed` | The person stopped or did not agree | |

- **The source is never changed.** Its type here has no writing operation. Neither side is deleted, also not after a success; the person does that.
- **Running again is safe.** `run` finds an equal copy and only compares it, so a lost answer (`copy: 'unknown'`) never makes a second one. A new preparation does too, except for a separate copy, which gets its identity from the preparation.
- **Nothing is merged.** A project that is there in another state is `identity-taken`, and stays. `separateAs` copies beside it as another project. So a project that went to a service and changed there comes back as a second one.
- **Room.** An allowance that is exhausted or cannot be read refuses before anything is sent. For a folder use `UNKNOWN_DISK_SPACE`: browsers do not tell, and a full disk ends the copy with nothing left there.
- **Earlier revisions get new tokens**, in the same order. The destination's limits decide how many fit. Recovery copies and the save record stay behind.
- **An interrupted copy into a folder** can leave files that are no project, or a project `restoreProject` completes, as with a backup.

`project-transfer.test.ts` runs between a pretend disk and the stand-in service: the round trip, cancelling at every step, the
connection lost at every request, the page ended after every change to the disk, two pages at once, changes on either side,
and a destination that keeps something else. `project-transfer.spec.ts` does the round trip in Chromium with a folder in the
browser's private storage, counts no request, and closes the page while it copies. Not tried: a real service, a folder on a
real disk, large projects, phones, Firefox and Safari.

## Work in one tab

Where a browser has no folder access, `createTabWorkspace` keeps documents in memory: a backup or single files are opened as
copies, and leave as a download. It never writes into browser storage. The rules for a page:

- **Say it before opening and as long as it is open** (`WorkspaceTabNotice.svelte`): closing, reloading or a crash loses everything since the last file. There is no recovery.
- **"Download started", never "saved".** Browsers do not report whether a download arrived.
- **Ask before leaving** while `hasUncopiedChanges`. An incomplete backup does not clear it. A change made while the backup was being read counts as not copied.

## What an editor may say

`save-state.ts` turns the answers of a storage into one status:

| Status | Means | Next |
|---|---|---|
| `saved` | The storage confirmed exactly this text | |
| `only-in-this-tab` | Kept by a storage that ends with the page | download a copy |
| `unsaved`, `saving` | Text the storage has not confirmed | |
| `failed` | Refused, stored text unchanged, typed text kept | save again |
| `unconfirmed` | No answer; the save may have landed | read the document, `reconcileDocument` |
| `conflict` | Somebody else changed it | the person chooses, `resolveConflict` |

Reading the document again never replaces unsaved text. A conflict is settled against the version the person was shown: if it
changed again meanwhile, the next save is a new conflict. Saving and retrying by timer stays with the editor;
[`document-autosave.ts`](../state/document-autosave.ts) does that for the Desk today, with a number where this has a token.

## Resources and execution

These two are separate from storage on purpose. `decideExecution` does not receive where documents are kept.

- **Local stays local.** The person chooses the place for a run. If that place cannot do it, the run is refused; the other one is never used in its stead.
- **Remote is off by default.** Allowed, it still asks each time. Consent covers one `RemoteDisclosure`: this run, recipient, documents, size and estimate. Any change asks again.
- **Unknown is not free.** An allowance that is missing or cannot be read admits nothing. `unmetered` has to be said explicitly.
- **Examples are marked.** `basis: 'example'` is shown as an example, never as a price or a measurement.

### Running a job

`indexProject` is the example of a local job. It takes any storage and has no way to send anything.

- **Bounded.** `INDEXING_LIMITS` caps documents, bytes and time, `MAX_INDEX_WORDS` the size of the index. A document that does not fit is named in `leftOut`, so a search can say that it is incomplete.
- **Cancelled at once.** The worker is ended, also in the middle of a document, and its index is gone. The caller closes a finished indexer when the project closes.
- **Never stored.** The index holds words of private documents. It lives in memory and is rebuilt.

`runRemotely` is the other place, chosen by the person and never by a failed local job.

1. The policy, the connection and the allowances are checked. If one refuses, nobody is asked and nothing is sent.
2. `askConsent` shows the `RemoteDisclosure`: recipient, documents, bytes, estimated use.
3. All three are checked again, because the question may have been open for minutes.
4. The request is sent once. It is the byte sequence that was measured for the question, so a later edit is not in it, and neither are names, paths or the project.

A cancelled or failed run says with `sent` whether documents left the device. If they did, the use may have been counted; there is
no retry, and another attempt asks again. The answer is untrusted input: `DocumentIndex.fromUntrusted` accepts only an index of the documents that were sent.
Whether a worker is worth it, and the requests counted in a browser: [workspace-indexing](../../../scripts/perf/workspace-indexing/README.md).

The policy decides, it does not count. `resource-account.ts` counts; see [managed storage](managed-storage.md).

## What a person can see and change

[`WorkspaceStatusMenu`](../components/workspace/WorkspaceStatusMenu.svelte) is one button; it loads `WorkspaceControls` and
the session when it is pressed. The Desk's bar, the offline Desk and the account settings use the same one. It knows a
`WorkspaceSession`, not the Desk, and asks no server for anything.

- **Workspaces on this device** come from this browser's memory of folders. There is no list of them on a server.
- **Backed up** means that a complete backup file was started here. Browsers do not say whether a download arrived, and other backups are unknown, so the panel says that. The date stays only with a remembered folder.
- **Large files.** `measureProject` reads names and sizes, never contents, and only inside the workspace's own projects. Nothing can be deleted from the list. A size the storage cannot read is `null` and shown as unknown.
- **Copying a project** shows the disclosure first and offers to work in the other place only after `verified`. The original stays.
- **Example allowances** are a [showcase of their own](../../routes/[[locale=locale]]/(public)/showcases/allowances/+page.svelte), away from a person's real workspace. `EXAMPLE_PLANS` holds every figure, `basis: 'example'` puts the label beside it, and what the example service counts is what that tab did with it. A service appears only after `ask` was chosen, and every run still asks. A refusal or failure on one side never starts the other.

Checked by `tests/browser/workspace-controls.spec.ts` and `allowances.spec.ts` in Chromium, with a folder in the browser's private storage. Not tried:
a real service, Firefox, Safari and a real phone.

## For the pieces that follow

| Piece | Implements | Left open here |
|---|---|---|
| Another editor | an editor per document ending, registered in [`document-editors.ts`](../components/desk/local/document-editors.ts); #609 did text, #610 [sheets and records](../components/desk/local/file-formats.md) | everything around the editor is there: opening, saving, conflicts, moving. An editor gets text and reports text. Text fields change line ends and hide a byte order mark, so go through [`typed-text.ts`](../components/desk/local/typed-text.ts) as `TextSource.svelte` does |

If one of them needs a promise this contract does not make, change the contract and its suite, not only the adapter.
