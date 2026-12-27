# Managed storage and resource accounting

Pieces #606 and #607 of Adaptive Workspace & Resources (#597): a portable workspace kept by a service, and what a person used of it.

**State.** The adapter and the account are complete and tested. The service behind them is a stand-in in memory
(`managed-reference.ts`): no server, database, account or payment took part, and every allowance in the tests is made up.

## How the Desk's cloud files map to the contract

Read from the code on 2026-12-27; the Desk was not changed. The Desk keeps a person's files in `desk.file` and one detail table
per type, reached through `/api/desk/files` and `/api/desk/folders`.

| Contract | The Desk today | Missing |
|---|---|---|
| Project | None. Folders (`desk.folder`) form one tree per account | A unit that travels, its identity and name |
| Document identity | Made by the server (`createId.file()`) | The caller's identity. A create sent twice makes two files |
| Document text | Markdown is text; sheets and records are JSON in the database | The exact text of a file. Sheets are recalculated on saving |
| Path | Folder and name; names may repeat in a folder | Unique, portable paths |
| `readDocument` | `GET /api/desk/files/[id]` | |
| `createDocument` | `POST /api/desk/files`, empty sheets and records only | Text documents. Markdown is created by import or the assistant |
| `saveDocument` | `PUT` with `expectedVersion`; the row is locked, a stale save answers 409 and changes nothing | Markdown: `updateMarkdownByFileId` has the check, but no route offers it |
| `RevisionToken` | `version`, a number per file | Nothing: the number becomes the token |
| `moveDocument` | Rename and move are two requests | One change of name and folder together |
| `deleteDocument` | `DELETE`, without a version; restorable until the trash is emptied | Refusing when the document changed since |
| History | `desk.file_revision` keeps the earlier content of each overwrite | A way to list or read it from the page |
| Recovery copies | In the browser (`localStorage`) | A place in the storage |
| Assets | Images belong to the blog (`/api/blog/assets`) | Files that belong to a project |
| Repeating a request | A save is safe because of its version | A request identity for create, move and delete |
| Use and limits | Requests per minute and a size per request | Bytes per account, an allowance, what is left |

So the Desk's API cannot implement `WorkspaceStorage` as it is: projects, identities chosen by the caller, assets and accounting
need new columns or tables, which #597 excludes. Its central promise, a save against a version under a lock, is the one the
contract makes too. The stand-in supplies the rest, so that the page's side can be built and tested now.

## The parts

```
editor ── WorkspaceStorage ── managed-storage.ts ── ManagedService ── managed-reference.ts (or a real service)
                                                                        └─ resource-account.ts
```

`ManagedService` has three calls: `describe`, `call` and `usage`. An HTTP version puts `call` into a request and throws
`RequestNotSentError` only when it is certain that nothing left the device. Sign-in and account separation belong to it.

## Repeating a request

A lost answer leaves open whether the change happened. Every call carries an identity that stays the same for all its attempts:

1. The adapter tries three times, waiting 0.5 and 1 second. Then it answers `access-lost`, with `unknown` if any attempt may have arrived.
2. The service remembers each change with its answer for a day, and gives a repeat the same answer without doing it again.
3. The same identity with other content is refused.
4. After that day a repeated save or create is still refused, as `conflict` or `identity-taken`. A late rename could undo a newer one, so nothing may repeat a request that late.

A real service has to store the change, the remembered answer and the count in one transaction. The stand-in does one change at a time instead.

## A whole project

A project is too much for one request, so `placeProject` becomes several, under one identity made by the page:

| Call | The service |
|---|---|
| `beginPlacement` | gets names, paths, sizes and digests, checks them and the identity, and sets the space aside |
| `placeContent` | takes one content, and only if it has a size and digest from that list. Equal contents are sent once |
| `finishPlacement` | lists the project, if every content is there |
| `dropPlacement` | forgets it and frees the space, after a refusal or a cancel |

- **Nothing is listed before `finishPlacement`.** It is the only call whose lost answer leaves open whether the project is there.
- **An abandoned one ends by itself**: after a day, or when the same project is begun again.
- **What is set aside counts as used**, shown as `held`, so other work cannot take it meanwhile.

## Counting

| | Stored bytes | Compute, transfer, AI tokens |
|---|---|---|
| Counted | What is stored now, measured again after each change | Each run, under its identity |
| Repeated request | Cannot count twice: nothing is added up | `repeated`, nothing is added |
| Reset | Never; deleting frees space | Daily or monthly at 00:00 UTC, or never |

**Runs.** `hold` sets the estimate aside before the work starts, so two runs cannot both take the last of an allowance.
`settle` replaces it by what was used.

- At most the estimate is counted, because the person agreed to no more. The work itself has to stop there.
- A run that never reports back stays counted in full until the reset. Unknown is not free.
- A run counts in the period it began in. Its identity is remembered for that period and the next.
- Several allowances for one resource, such as a day and a month, all need room.

**Over the limit.** This happens when an allowance is reduced. Reading, moving, deleting, shortening and recovery copies keep working;
only growth is refused, as `no-space`. Nothing is deleted and nothing is bought.

**What cannot be read** is `unknown`, never zero and never the last number seen. New work and growth are refused, and storage then
answers `failed` rather than `no-space`, because nobody knows that it is full.

**Examples and measurements.** `basis` says whether the included amount is an example, `usedBasis` whether the use is.
Here stored bytes are measured against an example limit. Show both; never show an example as an offer.

```ts
const account = createResourceAccount({
	plans: [
		{ resource: 'storage-bytes', included: 50_000_000, resets: 'never', basis: 'example', usedBasis: 'measured' },
		{ resource: 'compute-seconds', included: 600, resets: 'monthly', basis: 'example', usedBasis: 'example' },
	],
});
const service = createManagedReference({ workspace: newWorkspaceId(), account });
const { storage, usage } = await connectManagedStorage(service);
```

`usage()` fits `decideExecution` as its `allowances`, and `RemoteDisclosure.run` is the identity for `hold`.

## Limits

- Earlier revisions, recovery copies, names and project files are not counted. A real service has to bound them itself; the stand-in bounds only revisions.
- The stand-in forgets everything with the page, so its `lasting` is `tab` and its documents are never called saved.
- Adopting, forgetting, checking and restoring files is `unsupported`: nobody else can change files in a service.
- One content is one request, so an asset has to fit into one. The bytes that travel are not counted against `transfer-bytes`.
- A project's earlier revisions arrive with it and, like all earlier revisions, are not counted.
- Not tried: a real connection, two processes, a database, or real accounts.
