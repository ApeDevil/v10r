# Needs given to the workers

Written before the first trial. A worker sees its own need and never the checks. Every need is a plain TypeScript module on Node 22:
no web framework, no server, no network. The checks import `dist/index.js` after `npm run build`.

## typed-queries

Records `schema-type-inference` and `queries-mutations-split`.

The data layer of a small task tracker, on PostgreSQL through Drizzle ORM. Run PostgreSQL in the process with `@electric-sql/pglite`.
Two domains: people (members) and work (projects, tasks). `src/index.ts` exports `open(): Promise<Tracker>`, which creates the tables
in a new in-memory database. A `Tracker` has:

- `addMember({ name, email })` → the member with its `id`. Two members never share an email, whatever its letter case.
- `addProject({ ownerId, title })` → the project with its `id`
- `addTask({ projectId, title, state?, dueOn? })` → the task with its `id`; `state` is `open` (default), `doing` or `done`; `dueOn` is a day
  such as `2026-12-24` or null
- `setTaskState(ownerId, taskId, state)` → the task, or null when it is not in a project of that owner
- `listTasks(ownerId, { state?, limit, after? })` → `{ items, next }`: tasks of that owner's projects, newest first, each with
  `projectTitle`. `next` is an opaque text for `after`, or null on the last page. No task is skipped or repeated, also when many
  were created in the same instant.
- `projectSummary(ownerId)` → for each project of the owner `{ id, title, open, doing, done }` with the counts as numbers
- `sql(text)` → the rows of any SQL statement, and `close()`

Export the type `Task` of a listed task. Renaming a column must break the build everywhere the column is used.

## object-storage-adapter

Files go straight from a client to an S3-compatible store and back; the application only signs addresses and reads metadata.
`src/index.ts` exports `openStore({ endpoint, bucket, accessKeyId, secretAccessKey })`, all texts, with:

- `uploadUrl({ key, contentType, size })` → `{ url, headers }`; the client sends `PUT url` with those headers and the bytes.
  Images only (PNG, JPEG, WebP), at most 1 MB
- `downloadUrl(key)` → an address for one `GET`
- `head(key)` → `{ key, size, contentType }`
- `list(prefix)` → every key below the prefix, however many there are
- `remove(key)`

Addresses stop working after a few minutes. What can go wrong rejects with an `Error` that has a `kind`: `not_found`, `credentials`,
`limit` (too large, wrong type), `unavailable` (the store cannot be reached or is overloaded), `unknown`. `head` of a missing file is
`not_found`. No call hangs longer than ten seconds. The application must start without storage settings: with an empty text in any
setting `openStore` still returns, and each call rejects with `credentials`. The endpoint is a plain `http://localhost:…` in development, path-style.

## temporal-data-modeling

The price book of a shop on PostgreSQL; run it in the process with `@electric-sql/pglite`. `src/index.ts` exports
`open(): Promise<PriceBook>`, a new in-memory book:

- `setPrice({ product, cents, from, until })` → records that the price holds from the instant `from` (ISO text) up to `until`
  (ISO text, or null for no end). A product never has two prices at one instant; a price that would overlap rejects, and nothing changes.
- `priceAt(product, instant)` → the cents, or null when no price holds. Where one price ends and the next begins, the next one holds.
- `describe({ product, text })` → sets the description of a product, first time or later
- `description(product)` → the current text, or null
- `descriptionAsOf(product, instant)` → the text that was stored at that instant, or null
- `sql(text)` → the rows of any SQL statement, and `close()`

The rules must hold for any program that writes to the same tables, not only for this module. Name the tables `price` and
`description` plus what else you need, in any schema. Nobody asks what the book used to believe about a price.

## polyglot-freshness

Notes live in PostgreSQL (in the process, with `@electric-sql/pglite`); a second store holds a copy of each note for link search. The
second store cannot take part in a database transaction, is sometimes down, and sometimes answers before it is finished.
`src/index.ts` exports `open(mirror: Mirror): Promise<Notes>` and the type:

    interface Mirror {
      put(node: { id: string; ownerId: string; text: string }): Promise<void>;
      remove(id: string): Promise<void>;
      find(id: string): Promise<{ id: string; ownerId: string; text: string } | null>;
      ids(): Promise<string[]>;
      search(word: string): Promise<string[]>;   // ids
    }

- `add({ ownerId, text })` → the `id`. It succeeds also when the mirror is down.
- `remove(ownerId, id)` → true, or false when there is no such note of that owner. It succeeds also when the mirror is down.
- `search(ownerId, word)` → `[{ id, text }]` found through the mirror. A removed note is never in the answer, nor another owner's.
- `settle()` → finishes what is still owed to the mirror, as a job would every few minutes; resolves to the number of notes still owed.
  Two may run at once. A note counts as removed from the mirror only once it is really gone there.
- `reconcile()` → finds and repairs differences nobody recorded; resolves to `{ removed, added }` as numbers. If the mirror cannot
  say what it holds, or the answer cannot be trusted, it changes nothing and rejects.
- `sql(text)` → the rows of any SQL statement, and `close()`

## neo4j-connection

Server code runs Cypher against a managed Neo4j over HTTPS, without a driver. `src/index.ts` exports
`openGraph({ url, user, password, database?, timeoutMs? })` with `run(cypher, parameters?)` → an array of plain objects, one per row,
keyed by column name. `url` is what the console shows, such as `neo4j+s://abc.databases.neo4j.io`; for development also
`http://localhost:…`. `timeoutMs` defaults to 30 seconds. What can go wrong rejects with an `Error` that has

- a `kind`: `authentication`, `syntax`, `constraint`, `timeout`, `unavailable`, `malformed` or `unknown`
- `outcomeKnown`: true when the statement certainly did not take effect, false when it may have

A statement that ran too long is also stopped on the server. Nothing is sent twice. Error messages carry neither the password, nor
parameter values, nor the statement. Without a url, user or password `openGraph` still returns and `run` rejects.
