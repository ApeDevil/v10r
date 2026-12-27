# Database tests: which lane proves what

| Lane | Files | Command | What its result means |
|---|---|---|---|
| `db` | `*.pglite.test.ts` | part of `bun run validate` | SQL, constraints and lock mechanics on **one** connection |
| `postgres` | `*.postgres.test.ts` | `bun run test:postgres` | What two connections do to each other: lock waits, races, commit order |

PGlite has a single connection, so a race test there passes with or without the lock it is
meant to prove. A concurrency guarantee needs the `postgres` lane, with a control that shows the
race happening once the protection is gone.

## Running the postgres lane

```bash
bun run test:postgres                                      # every file
bun run test:postgres src/lib/server/http/x.postgres.test.ts   # one file
```

It needs the PostgreSQL server programs `initdb` and `postgres` (on `PATH`, or Debian's
`/usr/lib/postgresql/<version>/bin`); without them it fails. `startLocalPostgres(schema)` starts a
throwaway server on a Unix socket in a temporary folder and removes it on `close()`. It accepts no
connection string and points the production driver at that socket, so no other database can be
reached. Every start is an empty database. Pass the tables the test uses plus their `pgSchema` objects and every table they reference.
A test with synthetic tables passes `{}` and creates them through `db.execute`; `db.$client.connect()`
hands out one raw connection. pgvector is not installed, so tables with a `vector` column stay in the `db` lane.

`folder-tree-contention.postgres.test.ts` is the example to copy: the unprotected race, the
protected one, and an unrelated writer that must not wait. `untilWaitingForLock(pid)` orders the
two transactions by what the server reports; do not order them with a sleep.

## Reading the last lines of a run

| Line | Meaning | Exit code |
|---|---|---|
| `NOT REQUESTED, 1 test file not run` | An ordinary run; the lane proved nothing. Naming one of its files makes this an error | 0, or 1 if named |
| `ABSENT, no test ran` | The lane was asked for and no file matched | 1 |
| `SKIPPED, none of 3 tests ran` | Files matched, every test was skipped | 1 |
| `EXECUTED, 2 tests ran in 1 file, but 1 SKIPPED` | Part of the proof is missing; the skipped tests are listed | 1 |
| `EXECUTED, 3 tests ran in 1 file` | Everything asked for ran; the exit code says whether it passed | 0 or 1 |

`redis` and `neo4j` report the same way. Quote the `EXECUTED` line when you report a result; a green
`bun run validate` says nothing about these lanes.
