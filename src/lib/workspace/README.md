# Portable workspace contracts

What a person's own workspace is, whatever keeps it: a folder they chose, a managed service, or one browser tab.
Pieces #601 and #605 of Adaptive Workspace & Resources (#597). It rests on what was found about
[the Desk](../../../docs/blueprint/desk/workspace-audit.md), [folder access](../../../scripts/workspace/folder-access/README.md)
and [storage formats](../../../scripts/perf/workspace-storage/README.md).

**State.** Contracts, format 1, a storage in memory, one in a folder the person chooses with the dialog that sets it up
([`WorkspaceSetupDialog.svelte`](../components/workspace/WorkspaceSetupDialog.svelte)), a
[managed storage](managed-storage.md) with a stand-in service, and a first job, indexing documents for search. No page uses
them yet. The only remote services are stand-ins.
Nothing here imports the Desk, Svelte or the network. Only `remembered-folders.ts` uses browser storage, for a reference
to the folder and never for anything in it.

A *portable workspace* is not the Desk's `Workspace`, which is a saved panel layout.

| File | Owns |
|---|---|
| `identity.ts` | Identities of workspaces, projects, documents, assets and writers; the opaque `RevisionToken` |
| `portable-path.ts` | Which names are safe on every system, and which cannot exist together |
| `document-text.ts` | Text to bytes and back without a change |
| `manifest.ts` | The two manifest files: reading, checking, migrating, writing |
| `recovery-copy.ts` | The stored form of unsaved text |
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
| `file-storage.ts` | Format 1 on any `WorkspaceFiles`: every rule about projects, documents, history and recovery |
| `memory-storage.ts` | Files in memory, for tests and work that lasts as long as the tab |
| `folder-files.ts`, `folder-storage.ts` | Files in a chosen folder, and what such a storage can promise |
| `folder-connection.ts` | Choosing, creating, opening and reconnecting a folder, before a storage exists |
| `remembered-folders.ts` | The folders a person asked this browser to remember |
| `managed-storage.ts` | `WorkspaceStorage` on a service: the calls, repeating them safely, reading use |
| `managed-reference.ts` | A stand-in for that service, in memory, for tests and examples |
| `resource-account.ts` | Counting use against configured allowances, each request once |
| `storage-contract.fixture.ts` | The test suite every storage has to pass |

## The parts

- A **workspace** holds projects. It has an identity, so a page that reconnects can tell whether the folder at that place is still the same one.
- A **project** is the unit that travels. Its folder contains everything it needs and refers to nothing outside.
- A **document** is text a person edits. It has revisions.
- An **asset** is a file of any kind that is never edited in place. A new picture is a new asset, so its SHA-256 stays valid.

The caller makes every identity (`newDocumentId()`), not the storage. A copy to another storage therefore keeps identities,
and a repeated request is refused as `identity-taken` instead of creating a second document.
An identity is not a secret and says nothing about the content. Addresses, layouts and logs may hold it, never a path or a name.

## Format 1

```
workspace.json                                   kind, format, id
projects/<folder>/project.json                   kind, format, id, name, documents, assets
projects/<folder>/<path>                         the documents and assets, as ordinary files
projects/<folder>/.workspace/history/<document id>/<revision>.txt
projects/<folder>/.workspace/recovery/<document id>/<writer>.json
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
- **`workspace.json` lists no projects.** They are found by looking in `projects/`, so a project folder can be copied in or taken out by hand. Two folders with one project identity are reported as `duplicate-project` and neither is written, because nobody can tell which is meant.
- **The folder name is for people.** Renaming a project changes `name` only.
- **`.workspace/` holds helpers.** Deleting it loses history and recovery copies, never a document. An adapter may add a listing or a search copy there; both must be rebuildable.
- **Links between documents** are ordinary relative links in their text, so they work in other programs. The manifest does not repeat them.
- **No settings travel.** Permission to run something remotely, consent and allowances are not in the format, so a project from somebody else cannot bring them along.

### Names

`pathProblem` accepts only paths that work on Windows, macOS, Linux and in Chromium's folder access: relative, no hidden or
device names, no control or direction characters, Unicode in NFC, at most 200 bytes per part and 480 in all.
Two paths that differ only in case or Unicode form collide, also on a system that could tell them apart.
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
3. Before the first write in the new format, the storage keeps the old manifest beside it. A failed upgrade leaves the old one in place.

Format 1 is the first, so there is no migration yet. `readManifest` is tested with made-up steps. Point 3 is for the storage that first needs it.

## What a storage promises

`describeWorkspaceStorage` in `storage-contract.fixture.ts` tests these for any storage. A new one runs it with its own `open`.

1. **`done` means finished.** For a folder that is when `close()` answered, not when `write()` did.
2. **A save names the revision it started from.** If the document is at another one, the answer is `conflict` and nothing changes. The token is compared, never read. Text that returns to an earlier state still gets a new token.
3. **A refusal says what happened to the data.** `unchanged`, or `unknown` when the write may have landed.
4. **A refusal is a code.** No path, name, text or system message goes into it.
5. **What is not supported is refused** as `unsupported` and listed as absent in `capabilities.operations`, so an interface can leave it out beforehand.
6. **Files it did not list are only named**, never opened, changed or deleted, until the person adopts one.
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
| Create, add an asset | file, then manifest | an unlisted file |
| Save | earlier text into history, then the document | one revision too many |
| Move | new file, manifest, then remove the old file | an unlisted copy |
| Delete | manifest, then file and helpers | an unlisted file |

A move that changes only case must be a rename of the file. Writing the new name and removing the old one would delete
the document on a disk that ignores case.

## A folder on the person's disk

`folder-connection.ts` turns a folder into a storage or into one code that says why not. Before the browser's own window
opens, the dialog says that the folder holds the only copy, that backing it up is the person's job, and how far the
permission reaches.

| Way in | What it does | What it leaves alone |
|---|---|---|
| Create inside a chosen folder | Adds `Velociraptor`, or `Velociraptor 2` when that name holds something else | Everything beside it. It looks for `workspace.json` and for its own folder name, and lists nothing else |
| Create in a folder made for it | Uses the chosen folder itself | A folder that holds anything is refused, by names only |
| Open | Finds `workspace.json` in the folder or in its `Velociraptor`; opens a writer and drops it to see that saving is possible | Writes nothing |
| Reconnect | Asks for access again, then compares the identity in the folder with the remembered one | A moved, emptied or replaced folder is refused before anything is written |

- **Creating writes `workspace.json` and reads it back.** If that fails, the file and the folder it made are removed again.
- **The chosen parent folder is not kept.** The connection and the remembered entry hold the workspace folder only. The
  browser's permission is wider: Chrome keeps it for the parent, and lists the parent again when it asks on a later visit.
  Only a folder made for the workspace avoids that, so the dialog offers it.
- **Remembering is off until the person ticks it.** One IndexedDB entry holds the handle, the workspace's identity and a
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

Not tried: Windows, macOS, phones, synchronized folders. On Android the storage reports `replacement: 'none'`, and the
dialog says that an interrupted save can damage a file. Interrupted saves, two tabs and a full disk are for #603.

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

## For the pieces that follow

| Piece | Implements | Left open here |
|---|---|---|
| #603 saving | promises 1 to 3 on a disk, bounded history, migration step 3 | taking turns between two tabs (`inTurn` covers one connection), damaged files, the limits of history |
| #604 export | the format in one file | safe unpacking, digests of documents, projects larger than memory |
| #608 Desk | the dialog and the connection in Local mode | naming the remembered folder on `/privacy`, reconnecting after `access-lost` |
| #607 transfer | copying through the contract; a test does it for documents | assets, history (by saving old texts in order), checking before switching |

If one of them needs a promise this contract does not make, change the contract and its suite, not only the adapter.
