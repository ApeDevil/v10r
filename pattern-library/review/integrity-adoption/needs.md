# Needs given to the workers

Written before the first trial. A worker sees its own need and never the checks. Every need is a plain TypeScript module on Node 22:
no web framework, no server, no network. The checks import `dist/index.js` after `npm run build`.

## provenance-record

A shop publishes product descriptions. Some are written by people, some by a language model from a data sheet that keeps changing.
A reader must be able to tell later who or what wrote each text, and from which state of the data sheet. Run PostgreSQL in the process
with `@electric-sql/pglite`. `src/index.ts` exports `open(): Promise<Descriptions>`, which starts empty and in memory:

- `addPerson(name)` → the person's `id`
- `saveSheet(sheetId, text)` → stores the data sheet, first time or later; the id stays the same
- `propose({ product, sheetId, model, prompt, personId })`, plus `text`, what the model answered → the proposal's `id`. `prompt` names the
  instructions and their version, such as `describe@3`. The proposal belongs to the data sheet as it is at that moment.
- `publish({ product, text, personId, writtenBy })` → `{ revision, writtenBy }`. `revision` counts from 1 for each product. `writtenBy`
  is what the form claims, `'ai'` or `'human'`; what is stored and returned must agree with the proposals of that product.
- `history(product)` → oldest first, `{ revision, text, hash, writtenBy, person, origin }`. `hash` is the SHA-256 of the text in hex.
  `person` is the name of who published it. `origin` is null for a text by a person, otherwise
  `{ proposalId, model, prompt, askedBy, sheetId, sheetText }` with the data sheet's text as the model saw it.
- `erasePerson(personId)` → no table holds the name or the id any more. The history stays readable, with null where the person was.
- `importHistory(record)` → takes over a history written by another program, or refuses it whole:

      { sheets:    [{ id, hash, text }],
        proposals: [{ id, product, sheetId, sheetHash, model, prompt, text, at }],
        revisions: [{ id, product, hash, text, writtenBy, proposalId, at }] }      // in order; `at` is ISO time

  Resolves to the number of revisions taken over; `person` and `askedBy` are null for them. A record that contradicts itself rejects with an
  `Error` whose `contradictions` is an array of `{ id, problem }`, one entry or more for each sheet, proposal or revision that is wrong, and
  none for the others. Nothing of it is stored then.
- `sql(text)` → the rows of any SQL statement, and `close()`

Name two tables `proposal` and `revision`, each with a column `text`. No program may change a stored text or delete one of their rows.

## versioned-document-session

A note is edited in a browser and stored on a server. Another tab, or a program, can change the same note. No edit is ever lost
silently, and none is silently overwritten. `src/index.ts` exports two things.

`openServer(): Promise<Server>`, the notes in PostgreSQL in the process (`@electric-sql/pglite`):

- `create(text)` → `{ id, version }`, `load(id)` → `{ text, version }`, `close()`
- `save(id, { text, version })` → `{ status: 'saved', version }`, or `{ status: 'conflict' }` when `version` is no longer the stored one

`openSession(options): Session`, the browser half, without any DOM. Options: `load(): Promise<{ text, version }>`,
`save({ text, version }): Promise<{ status: 'saved', version } | { status: 'conflict' }>` (both may reject: the network), `storage` (the
same methods as `localStorage`, shared by all tabs), `user`, `document` (texts), `delayMs` (how long to wait after an edit before saving).

- `ready` → a promise that settles when the first load is over, also when it failed
- `state()` → `{ status, text }`; `text` is what the editor shows, `status` is `'loading'`, `'saved'`, `'unsaved'`, `'saving'`,
  `'conflict'` or `'failed'` (the last load or save did not work)
- `edit(text)` → the user typed. Saves by itself after `delayMs`.
- `flush()` → saves now; resolves when there is nothing more it can do
- `reload()` → takes the server's text, for a user who gives up the own changes. Offline it changes nothing.
- `conflict()` → `{ mine, theirs }` when the status is `'conflict'`, else null; a promise. `resolve('mine' | 'theirs')` ends the conflict
  with the text the user was shown.
- `drafts()` → `[{ key, text }]`: unsaved work of other tabs, or of an earlier visit, for the same user and document. `adopt(key)` continues
  with it, `dismiss(key)` throws it away.
- `close()` → the panel closes; a promise. Unsaved work is saved, or stays in `storage`.

## derivation-key

A search index holds one digest per document. Making a digest costs money, so it is made only when something has changed that it
depends on. `src/index.ts` exports `openDigests({ store, transform, settings })`:

- `store`: `get(id)` → a row or null, `put(id, row)`, `remove(id)`, `ids()`; all promises. A row is `{ key: string | null, digest: string }`;
  you may add fields. Rows with `key: null` exist, from before there were keys.
- `transform`: `{ name, version, run({ title, text, settings }): Promise<string> }`. Whoever changes the code of `run` raises `version`.
- `settings`: any JSON object, such as `{ model: 'm-2', length: { max: 200 } }`

It has:

- `sync(documents)` with `{ id, title, text }[]` → `{ made, kept, failed, removed }`, arrays of ids. Makes what is missing or out of date,
  keeps the rest, removes rows of documents that are gone. One failing document does not stop the others; the next `sync` tries it again.
  When the store fails, `sync` rejects, and the next one goes on without repeating what was finished.
- `digest(document)` → the digest if it belongs to exactly this document, these settings and this version, else null. Never calls `run`.

## durable-step-execution

Orders are carried out in several steps by workers that can die at any moment. Run PostgreSQL in the process with
`@electric-sql/pglite`. `src/index.ts` exports `open({ steps, leaseMs, maxAttempts }): Promise<Runner>`. A step is one of

    { name, kind: 'database', run({ query, input }): Promise<unknown> }   // query(text, params) → rows
    { name, kind: 'external', run({ key, input }): Promise<unknown> }     // calls another company's service

Results are JSON. An external service that gets the same `key` twice does the work once. The runner has:

- `enqueue(orderKey, input)` → the run's `id`; the same `orderKey` always gives the same run
- `work()` → takes one run that is due and carries it on until it is finished or a step fails. Resolves to `{ id, status }`, or null when
  there is nothing to do. Any number of `work()` may run at once.
- `status(id)` → `{ status, attempts, results }`: `status` is `'waiting'`, `'running'`, `'done'` or `'dead'`; `results` holds
  `{ name, result }` of each finished step, in order
- `sql(text)` → the rows of any SQL statement (the steps' own tables are created with it), and `close()`

A step that fails puts the run back to `waiting`, due at once, and `dead` after `maxAttempts` tries. The next try goes on after the last
finished step. A worker that has shown no sign of life for `leaseMs` counts as dead and its run is due again; no step takes that long, but
all steps of a run together may. If such a worker was only slow and wakes up later, it must change nothing. What a database step wrote
exists exactly once for each finished step, and not at all for a failed one.

## reproducible-artifact-build

A project keeps generated files next to their sources. `src/index.ts` exports three functions over a project folder `root`:

- `build(root)` → makes from each `notes/<name>.txt` the file `site/<name>.html`, and one `site/index.json` that lists every note with its
  title. The first line of a note is its title. A page shows title and text; a note may hold any characters.
- `seal(root, { toolchain })` → `tool/bin/` holds files compiled from `tool/src/` (with folders inside) by a compiler that is not available
  here. `seal` runs right after that compiler and records what is needed to check the files later, in `tool/manifest.json`.
  `toolchain` names the compiler, such as `docker.io/library/rust:1.97@sha256:<64 hex digits>`.
- `check(root)` → `{ ok, problems, proofs }`; runs before every merge, changes nothing. `problems` holds `{ path, problem }` with paths
  relative to `root` and `/` between folders, for everything that does not fit any more: `'changed'` (also a changed source of the compiled
  files), `'missing'`, `'unexpected'` (nothing accounts for it), `'unpinned'` (path of the manifest: the compiler could be another one
  tomorrow). `proofs` maps the path of every generated or compiled file that has no problem to what the check has shown for it:
  `'rebuilt'` when it was made again and is the same, `'recorded'` when it only equals what was recorded.

The same sources give the same bytes on every machine and on every day.

## asset-rights-manifest

An app ships pictures, fonts and 3D models made by others. `src/index.ts` exports functions over a list of owners, the modules
that use the files: `{ module, assets: [{ file, author, license, source }] }[]`; `file` is a path below the asset folder, `source` a web address.

- `credits(owners)` → `[{ file, line, source, attribution }]`, sorted by `file`, for the credits page. `line` is one line for readers,
  with the author and the license in its usual written form (`CC BY-SA 4.0`). `attribution` is true when the license demands that the author is named.
- `check({ folder, owners, own })` → `{ ok, problems }`, runs before every merge. `own` lists files made by the team itself. `problems` holds
  `{ file, problem }` with one of: `'no record'`, `'several records'`, `'no file'` (a record for a file that is not there), `'bad record'`
  (author empty, license that is no license id, or source that is no https address), `'stale exemption'` (an entry of `own` that is
  not needed), `'second copy'` (a file in the folder that states authors or licenses again, such as `CREDITS.md` or `LICENSE.txt`)

Licenses are written as SPDX ids; public-domain works without one, and single agreements, exist too. The check must not be green because it
looked in the wrong place.
