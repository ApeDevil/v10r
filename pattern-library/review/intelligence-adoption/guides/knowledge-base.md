# Answers from own documents: adoption guide

Packages: `@electric-sql/pglite`, `@electric-sql/pglite-pgvector` (or any PostgreSQL with pgvector). `new PGlite({ extensions: { vector } })`, then
`create extension vector` before the tables. Outside v10r, take these files as models and leave the rest of `src/lib/server/retrieval`:

| Part | File |
|---|---|
| Pure chunker | `src/lib/server/retrieval/markdown-split.ts`, `plan.ts` |
| Search statement | `src/lib/server/retrieval/tiers/contextual.ts`, `rank.ts` |
| Skip key | `src/lib/server/db/content-hash.ts` |
| Replace in one transaction | `src/lib/server/db/retrieval/docs-corpus.ts` |
| Named sources | `src/lib/server/ai/catalog-citations.ts` |

Not needed: the graph tier, the HTTP endpoints, model-written chunk prefixes, the catalog lane, budgets.

1. `document(user_id, source, title, hash, headings)`, unique on user and source; `chunk(document_id, heading, text, embedding, words)` with a generated
   `tsvector`. Store the heading: v10r keeps it only inside a prefix.
2. Ingest: hash title and text; same hash: stop. Chunk, embed everything, and only then replace document and chunks in one transaction. A failed embedding
   then changes nothing.
3. Give chunks a hard maximum. v10r's chunker keeps one long paragraph whole, and its ingest drops everything after 50 chunks without a word.
   Skip headings inside code fences.
4. Search runs two lists, by vector distance and by words, each filtered by the user, and adds `1 / (60 + rank)`.
   - Join the words with OR (`to_tsquery('simple', …)` from cleaned words). `plainto_tsquery` wants all words of the question in one chunk.
   - PostgreSQL's ranks do not know rare words, so with OR a passage full of common words can beat the one with the error code. More weight for the word
     list (1.5) helps but is no proof: weight words by rarity, or put passages with the exact code first.
   - Catch a failed embedding and go on with words. v10r's `retrieve()` throws there.
   - `ORDER BY embedding <=> …` on an HNSW index filters after choosing neighbours. For small corpora use no index; else `hnsw.iterative_scan`.
5. The map is a query over `document`, never a text a model wrote.
6. `included` are the sources of the passages in the prompt; `cited` are those of them that the answer names. A name outside `included` is not a citation.
7. Two ingests of one source at once: the unique key and `on conflict … do update` leave one document.

**Added from the retest, not tested again**

- A slow older ingest can still overwrite a newer one. Queue writes per user and source, or compare a revision before replacing.
- Count title and heading into the provider's text limit, and shorten an overlong question before embedding it.
- A fence of four backticks is closed only by four or more. v10r's splitter closes it at three and then takes `# …` lines inside for headings.
