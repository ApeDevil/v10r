# Portable Workspace: adoption guide

How to give people a workspace they own in another application: documents in a folder they choose, one browser tab, or a service, and work that runs where they say. The Desk's [Local mode](./README.md#local-a-folder-on-this-device) is the reference; a [command-line program](../../../tests/workspace-consumer/field-notes.ts) that shares nothing with the Desk is the second user.

This page says what to take, what to tell people and what was proven. The contract itself (format 1, storage promises, limits, refusal codes) is owned by the [workspace contracts](../../../src/lib/workspace/README.md) and the service side by [managed storage](../../../src/lib/workspace/managed-storage.md).

Catalog records: `portable-workspace` (where documents live) and `consented-remote-run` (where work runs). They are apart on purpose: neither choice may decide the other.

## Take only what you need

Everything is plain TypeScript in `src/lib/workspace/`, with Valibot as the only package. Nothing in it imports Svelte, the Desk or the server.

| You want | Take | Write yourself |
|---|---|---|
| Documents in a folder, in a browser | `folder-connection.ts`, `folder-storage.ts` and what they import | the dialog, or adapt `WorkspaceSetupDialog.svelte` |
| Another place for files | `file-storage.ts` with a `WorkspaceFiles` of your own | ten small file operations; [disk-files.ts](../../../tests/workspace-consumer/disk-files.ts) is one for Node |
| Documents on a service | `managed-storage.ts` | the service. Only a stand-in exists here |
| No folder access | `tab-workspace.ts` | a notice that stays visible |
| Honest save messages | `save-state.ts` | when to save, and the words |
| A backup file | `create-backup.ts`, `open-backup.ts` | the dialog, or adapt `WorkspaceBackupDialog.svelte` |
| Moving between places | `project-transfer.ts` | the question and the switch afterwards |
| Work on a service, by consent | `execution-policy.ts`, `remote-run.ts` | the service, the question, where the choice is kept |
| Allowances | `resource-policy.ts`, `resource-account.ts` | the figures and lasting storage for the counts |

1. Copy the files with their imports. `independent-consumer.test.ts` runs the command-line program in an empty project this way.
2. Run `describeWorkspaceStorage` from `storage-contract.fixture.ts` against your storage before building an interface on it.
3. Read `capabilities` and leave out what a storage does not offer. Never put browser storage in its place.
4. Keep names, paths and text out of addresses, logs, telemetry, layouts and assistant context. Identities may appear there.
5. Show the status of `save-state.ts`, not your own guess.

## What to tell people

| Subject | Say | Because |
|---|---|---|
| Permission | How far it reaches: Chrome keeps it for the folder that was picked, also when the workspace is a folder inside it | Only a folder made for the workspace limits it to that |
| Refusal | One text for a closed window, a refused question and a forbidden place | The browser gives one answer for all three |
| Responsibility | The folder holds the only copy, and backing it up is the person's job | No server has another one |
| Earlier versions | They undo a mistake and are lost with the folder | They lie beside the documents |
| Backup | "Download started", and to keep the file on another device | No page learns whether it arrived |
| One tab | Closing or a crash loses everything since the last file | Nothing outlives the tab |
| Remote work | Recipient, documents, size and estimated use, before each run | Consent covers exactly that |

## Limits of the format

- Documents end in `.md`, `.txt`, `.csv`, `.json` or `.jsonl` and are UTF-8. Other files are assets, which are added and never edited.
- Names must work on Windows, macOS and Linux together; two that differ only in case collide.
- A workbook is JSON with values and formulas. Excel files are not read or written.
- No live editing by several people and no automatic merging or synchronizing.
- Another program can still write in the last milliseconds of a save. A folder storage says so with `staleWriters: 'checked'`.
- An unknown field or newer format is refused, never dropped.

## Self-service

A person can do all of this without support: create, open, reconnect and forget a workspace; use a folder of notes where it is; take back a deletion; see its size and large files; export one project or all; restore beside what is there; copy a project to another place and switch only after the copy was compared; take back the permission for remote runs. [What a person can see and change](../../../src/lib/workspace/README.md#what-a-person-can-see-and-change) lists the Desk's panel.

## Resources

- Every figure is configuration. `EXAMPLE_PLANS` holds invented ones, marked `basis: 'example'` and shown as examples. They are not prices.
- An allowance that is missing or cannot be read admits nothing. `unmetered` has to be stated.
- A run sets its estimate aside, then counts what was used, once per request and never more than was agreed.
- Over a reduced allowance, people can still read, shorten, move and delete.
- Work on the device needs no allowance. A local failure never starts a remote run, and the reverse.

## Recovery

| What happened | What helps |
|---|---|
| Page or browser ended during a save | `checkDocument` names it; the stored text or the last save is offered, never put back unasked |
| Another program changed the document | A conflict with both texts; the person chooses |
| File deleted by mistake | `deletedFiles`, `undeleteDocument`, `undeleteAsset` for 30 days, a document with its earlier versions |
| Project folder copied in a file manager | Both have one identity, so neither is opened by chance; `separateProject` gives the copy its own |
| Document or `project.json` damaged | `restoreDocument`, `restoreProject`; the damaged file is kept |
| Access withdrawn, folder moved or replaced | `access-lost`, nothing written; reconnect and compare the identity |
| Folder lost | Only a backup file kept elsewhere |

A killed process can leave a temporary file with private text: `.crswap` from Chrome, `.unfinished-…` from the command-line program. Neither is read or removed later.

## What was proven, and where

| Level | What | Where |
|---|---|---|
| Real windows, real folder | Permission, restart, crash, two tabs, full disk, no network, search for private text in the browser's profile | Chrome 159 on Linux: [the end-to-end run](../../../scripts/workspace/scenario/README.md), [folder access](../../../scripts/workspace/folder-access/README.md) |
| Real browser, pretend picker | Dialogs, Desk, backup, transfer, controls, offline use | `tests/browser/` in Chromium, with a folder in the browser's private storage |
| Real disk, no browser | The storage contract, conflicts, links that lead out, a folder that disappears | `independent-consumer.test.ts` with Node on Linux |
| Pretend disk or service | A stop after every write, lost answers, allowances | the unit tests in `src/lib/workspace/` |

**Not tried on a device:** Windows, macOS, any phone or tablet, Safari, power loss, removable and network drives, synchronized folders. Firefox was only seen to have no folder picker. No real service, account or paid provider took part. On Android the storage reports `replacement: 'none'` from documentation, not from a test.
