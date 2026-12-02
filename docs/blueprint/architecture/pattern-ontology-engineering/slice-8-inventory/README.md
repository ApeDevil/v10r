# Slice 8 inventories — platform-wide semantic integrity

The evidence behind [slice-8.md](../slice-8.md): read-only inventories of the tree at `9db8eae` plus the
Slice 8 working tree, measured on 2026-11-30 in a cloud session (no database, no Neo4j, no deployment was
contacted). Each file keeps **observed** facts (file:line) apart from **inferred** risks and **proposed**
targets. They are review material, not authorities: the canonical vocabulary stays `docs/naming.md`, the
schema stays `src/lib/server/db/schema/`, and nothing here is maintained after the review.

| File | Covers |
|---|---|
| [persistence.md](./persistence.md) | Every table (96 in 16 schemas): identity, owner columns, relationships, lifecycle, authority, retention; the 58 enums and free-text status words; findings P-1…P-30 |
| [server-ai.md](./server-ai.md) | Server domain responsibility map, duplicated decisions, the AI and agent concept map, authority traces from model intent to execution; findings S-1…S-11, A-1…A-13 |
| [retrieval.md](./retrieval.md) | Documents, chunks, embeddings, corpus maps, Neo4j labels and relationship types, citations, derivation identities, tenant boundaries; findings R-1…R-12 |
| [frontend.md](./frontend.md) | Routes, views, panels, components, navigation, state authorities, drafts, selection, forms; findings F-1…F-16 |
| [controls.md](./controls.md) | Every native interactive control (syntax-aware scan of 626 `.svelte` files), classified; the component-first gate design |
| [colors.md](./colors.md) | Every hardcoded color (615), classified; the color-token gate design |

The two scanners that produced `controls.md` and `colors.md` are investigation prototypes kept with the
review package (`poe-slice-8/scanners/`), not in the repository: the gates they inform are proposals until
ApeDevil authorizes them.
