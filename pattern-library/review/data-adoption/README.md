# Can a stranger adopt the Data patterns?

Trials of 24 December 2026 for issue #428. Library revision `99810cc`. No product surface reads this directory.

**Decision: yes for the six records tried, also without SvelteKit and without v10r's services. The cards should name better files and state
their rules.** Five fresh workers, given only a card and its links, each built a working module in a plain TypeScript project. A one-page
guide cut the library files they opened from 50 to 23. Both rounds passed every hidden check, so the guides made adoption cheaper, not more
correct. The workers also found faults in v10r's own code and docs (below). The other six records were assessed, not tried.

## All 12 records

`reconciliation.json` holds every record with its earlier review and the files its cited code pulls in without naming them. Earlier adoption
results were the reviewer's own: 11 read-throughs and one self-check. None was independent, so nothing was repeated.

| Record | Now |
|---|---|
| `schema-type-inference`, `queries-mutations-split` | Tried together, one need |
| `object-storage-adapter`, `temporal-data-modeling`, `polyglot-freshness`, `neo4j-connection` | Tried |
| `postgres-connection` | Assessed. Needs a Neon endpoint; the trials used an embedded PostgreSQL |
| `graph-modeling`, `graph-traversal` | Assessed. Need a real Neo4j; a stub cannot judge Cypher |
| `database-branch-refresh` | Assessed. Needs a Neon account |
| `database-bootstrap-seed` | Assessed. Next candidate: 122 files uncited, but it runs on an embedded database |
| `dev-to-prod-schema-workflow` | Assessed. Next candidate: two files, needs a local PostgreSQL server |

Chosen for typed queries and storage (required by the issue), for many uncited files, and for rules that break silently.

## Method

1. `needs.md` and `checks/` were written and committed before the first trial. A blank project passes none of them.
   The author's own solutions (`examples/`) were used to test the checks; no worker saw them.
2. **Card only**: one new worker per need, with `worker-instructions.md`, a blank project (Node 22, TypeScript 6), the local MCP package and a
   reader for the card's links. Every read was logged.
3. The reports became `guides/`, committed before the retry.
4. **Card and guide**: five new workers, same needs, same blank project.
5. All ten modules were checked at least three times across the two rounds, always with the same result once the checks were final.

Synthetic data only: PostgreSQL inside the process (PGlite 0.6.4), a stub of the Neo4j Query API, and `checks/s3-stub.mjs`, a store that verifies
signatures. Drizzle 0.45.4, AWS SDK 3.1197, Node 22.24.0.

## Results

Card only → card and guide, one worker each. Lab values. Details and every reported gap: `trials.json`.

| Need | Checks passed | Worked on try | Library files opened | KB read | Seconds | Tokens (thousand) | Setup |
|---|---|---|---|---|---|---|---|
| `typed-queries` | 11 → 11 of 11 | 1 → 1 | 21 → 5 | 218 → 84 | 257 → 168 | 172 → 113 | 3 packages |
| `object-storage-adapter` | 12 → 12 of 12 | 2 → 2 | 12 → 6 | 48 → 17 | 327 → 180 | 158 → 113 | 2 packages, a store to test against |
| `temporal-data-modeling` | 9 → 9 of 9 | 3 → 1 | 5 → 2 | 55 → 48 | 239 → 107 | 114 → 102 | 1 package, load `btree_gist` |
| `polyglot-freshness` | 11 → 11 of 11 | 1 → 1 | 4 → 4 | 82 → 70 | 297 → 229 | 155 → 137 | 1 package |
| `neo4j-connection` | 18 → 18 of 18 | 1 → 1 | 8 → 6 | 51 → 46 | 157 → 136 | 150 → 120 | none |
| **Sum** | 61 → 61 of 61 | | 50 → 23 | 454 → 265 | 1,277 → 820 | 749 → 585 | |

"KB read" leaves out the guide, about 2 KB. "Worked on try" is the worker's own statement. With one worker per cell, seconds and tokens show a
direction, not a size.

**Do the checks notice a fault?** 13 faults were planted in the examples, one at a time; 12 were caught. The one that passed drops the reopening
of a debt after a late copy: `reconcile()` repairs the same damage, and the need asks for no more.

## Faults found in v10r

Not changed here: they lie outside this directory, and `src/lib/server/db/` is a protected path.

| Where | Fault | Checked |
|---|---|---|
| `src/lib/server/db/errors.ts`, `classifyDbError` | Reads the SQLSTATE from the error itself, but Drizzle 0.45 puts it on `cause`. A duplicate key becomes `unknown` and 500 instead of `constraint` and 409. It also reads the message, which holds the query: a wrong query on a column named `timeout` counts as `timeout` | Run on PGlite |
| `src/lib/server/graph/index.ts` | `fetch` follows redirects, so a 307 can send a statement twice; the server's text, which can quote the statement, goes into the message; an unreadable success counts as ended; `btoa` throws on a password beyond Latin-1 | Read |
| `src/lib/server/store/errors.ts`, `classifyS3Error` | A lost connection and most 5xx answers become `unknown`, not `unavailable`. No call has a time limit | Read. Fixed since on `main` by #405 (`a6f56090`) |
| `docs/blueprint/db/graph.md` | The client snippet sends no `maxExecutionTime`; most examples use a driver session this pattern does not have | Read |
| `docs/blueprint/db/polyglot-freshness.md` | Outbox closes without a read-back and gives up after three tries; scenario 3 promises a retry the snippet does not do; reconcile trusts an empty inventory | Read |
| `docs/blueprint/db/relational.md` | `mapDbError` has the fault of `classifyDbError`; standalone `index()` and `db.query` examples contradict the same page | Read |
| `docs/stack/data/r2.md` | Points to a MinIO setup in `podman.md` that is not there | Read |

## Proposed card changes for #445

| Record | Change |
|---|---|
| `schema-type-inference` | Code: one small domain, `src/lib/server/db/schema/desk/`, instead of the whole folder. Say: name each column in `select`, `returning` and `values`, or a rename gets past the type check |
| `queries-mutations-split` | Code: `src/lib/server/db/desk/` and `reads-writes.gate.test.ts`. Say: `queries.ts` never writes, functions take a database handle, the owner check is part of the statement |
| `object-storage-adapter` | Code: add `src/lib/server/showcases/store/mutations.ts` and `queries.ts`, where the signing is. Say: sign type and length; outside R2 set endpoint, path style and region; `requestChecksumCalculation: 'WHEN_REQUIRED'`; a time limit per call |
| `temporal-data-modeling` | Code: put `src/lib/server/db/showcase/temporal.pglite.test.ts` first and note that `temporal-record.ts` has neither an entity nor the overlap rule. Say: stamp revisions with `clock_timestamp()` |
| `polyglot-freshness` | Code: add `src/lib/server/db/retrieval/mutations.ts`. Say: close only for the generation seen before the work, never give up on a debt, distrust an inventory that contradicts itself; the doc's outbox is weaker than the code |
| `neo4j-connection` | Code: `index.ts`, `errors.ts`, `config.ts` instead of the folder. Say: send `maxExecutionTime`, never send twice, after a lost answer the outcome is unknown |

These are light records, which hold no invariants; the sentences fit `summary`, `avoid_when` or the note of a code entry.

## Corrections made after seeing results

- Storage: the check sent the signed length twice and hung; it now leaves the length to the client, as a browser does.
- Three checks were added from what the workers found, then run against all modules: no redirect followed, an inventory that leaves out a
  note, a copy that lands after the mirror said yes. All ten modules passed.
- After the automatic review: a check that never settles now fails instead of ending quietly, and the typed-queries example keeps
  microseconds, so its paging check has something to lose. All modules and planted faults were scored again with the same result.
- After the retry the guides got a last section and the examples were tightened. Neither was tried again.

## Limits

One worker per cell, all the same kind of AI agent as the author, working in a session that knows this repository's rules. Three of the first
five opened the index of the project memory before they read that they must not; they report no use of it. The second five were told beforehand.
The commands of all ten were searched: none opened the repository, an example or another trial. No human adopter, no real Neo4j, R2 or Neon, no
second database connection, no browser upload. The checks cover what a need states, not everything a record claims.

## Run it

`examples/` holds one checked minimal solution per need. In an empty folder, with `<repo>` as the path of this repository:

```bash
printf '{"type":"module","private":true}' > package.json
printf '{"compilerOptions":{"target":"ES2023","module":"NodeNext","strict":true,"outDir":"dist","rootDir":"src","skipLibCheck":true,"types":["node"]},"include":["src"]}' > tsconfig.json
npm i typescript@6 @types/node@22 drizzle-orm@0.45.4 @electric-sql/pglite@0.6.4 @aws-sdk/client-s3@3.1197.0 @aws-sdk/s3-request-presigner@3.1197.0
mkdir src && cp <repo>/pattern-library/review/data-adoption/examples/neo4j-connection.ts src/index.ts   # typed-queries: copy the folder's content
npx tsc && node <repo>/pattern-library/review/data-adoption/checks/neo4j-connection.mjs .
bun <repo>/pattern-library/review/foundations-adoption/carry-along.ts data                              # reconciliation.json, run in the repository
```

A new trial: a blank project, `kit/` with `LIBRARY_SERVER` (`server.mjs` from `bun run mcp:local:build`), `LIBRARY_REPOSITORY`, `LIBRARY_REVISION`
and `CONSULT_LOG` set in `kit/env.sh`, one section of `needs.md`, `worker-instructions.md`, and a worker that sees nothing else.

## Sources

- [Neo4j Query API](https://neo4j.com/docs/query-api/current/query/): `maxExecutionTime` in seconds; requests answer 202 "regardless of whether the statements were
  successfully executed". So the checks include an error inside an accepted answer.
- [PostgreSQL, index order](https://www.postgresql.org/docs/current/indexes-ordering.html), through the finding of #400: the null order of index and query must match.
