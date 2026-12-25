# Derivation key: adoption guide

`src/lib/server/db/content-hash.ts` and `src/lib/utils/canonical-json.ts` are all the code you need. The ingest files show the same loop with a database around it.

```ts
const key = sha256(JSON.stringify([transform.name, String(transform.version), title, text, canonicalJson(settings)]));
```

1. Name, version and every input are separate elements of one JSON array. Never join texts yourself: `ab` + `c` equals `a` + `bc`.
   The library joins name and version as `name@version`; that is safe only for constants you write yourself.
2. Settings become text with sorted keys, at every depth. Pass them through JSON first: `canonicalJson` turns a `Date` into `{}`.
3. One function builds the key, for writing and for reading.
4. For each document: take a copy of the inputs, compute the key from the copy, compare with the row, run on **the same copy**, then write
   `{ key, digest }` in one put. A document or setting that changes meanwhile leaves the digest out of date, as it should.
5. No row, or a key of null: out of date.
6. When `run` fails, leave the old row alone: its key no longer matches, so nobody reads it and the next sync tries again. An error of the store
   is not an error of one document: let it end the sync. What was written stays written.
7. Remove rows whose document is gone, at the end.

**Added from the retest, not tested again**

- The snippet leaves out point 2: write `canonicalJson(JSON.parse(JSON.stringify(settings)))`.
- The copy of point 4 must be deep and new for each document, or a `run` that changes its settings spoils the next one.
- A result that is no text counts as failed.
- Two syncs at once both pay for the same digest; let them take turns, or join them.
