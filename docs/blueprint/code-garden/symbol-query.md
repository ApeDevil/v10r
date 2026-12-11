# Symbol query and rename preview

Status: **F7 from [research.md](./research.md) §4 and §10, goal #118.** A read-only script that
asks the installed TypeScript language service where a symbol is declared, who references it
(through barrels), and what a rename would edit. It writes no file, keeps no index and is not a
gate. Reach for it when a name is common (`allowed`, `denied`) or reached through a barrel;
for a distinctive name, grep is faster and loses little (research §4, E1b).

## Use

From the repository root, after `bun install`:

```bash
bun scripts/quality/symbol-query.ts locate <name>
bun scripts/quality/symbol-query.ts refs <name> [--in <path>] [--at <path:line:col>]
bun scripts/quality/symbol-query.ts rename <name> <newName> [--alias propagate|keep] [--in <path>] [--at <path:line:col>]
```

`--limit <n>` bounds the rows per section (default 25; totals always print), and `--json`
prints the whole result. Output is `path:line:column` plus a one-line excerpt, never a file.

| Exit | Meaning |
|---|---|
| 0 | answered |
| 1 | bad arguments, or the compiler refuses the rename |
| 2 | the name is ambiguous: narrow with `--in` or `--at` |
| 3 | no declaration of that name |

**Resolving a name.** A name with one declaration, or with exactly one exported top-level
declaration, resolves on its own and the other declarations are counted. Anything else is
reported as ambiguous with its candidates. `--in` keeps candidates whose path contains the
text; `--at` takes the symbol at an exact position and skips resolution.

**Alias policy.** `--alias propagate` (default) renames importers too: one name for one
concept. `--alias keep` is the language service's own default: importers keep the old name
through `newName as oldName`, which leaves two names for one concept (research §10).

## Reading the result

| Section | What it is | Complete? |
|---|---|---|
| Compiler references / rename edits | resolved by the compiler, labelled `declaration`, `import`, `re-export` or use | yes, for `.ts` files in scope |
| Unresolved, `.svelte` files | word matches in Svelte files; `[imports it]` marks files whose script imports the name | no: read each |
| Unresolved, generated surfaces | `docs/pattern-library/`, the MCP excerpt snapshot, bundles, SvelteKit type proxies and other built files | rebuild, never edit |
| Text residue | comments, strings, docs, data, i18n, other words in `.ts` files | no: read each |

`[protected]` marks a file under `.github/goal-driver-protected-paths`.

**Residue sweep after a rename.** The preview is the compiler half. For the rest:

1. Apply the compiler edits (with the editor, or by hand from the preview).
2. Read every `.svelte` row and every text row. Change the ones that name the symbol: comments,
   test titles, docs, and strings that data or contracts compare against code (the
   `CRAWLABLE_QUERY` contract strings in `src/lib/ced/` are the known case). Leave rows where
   the word means something else.
3. Rebuild the generated surfaces (`bun run patterns:build`, `bun run mcp:excerpts:build`) instead
   of editing them.
4. A `[protected]` row needs the human's authorization before it changes. `CLAUDE.md` and
   `AGENTS.md` are never edited as part of a rename sweep.
5. Run the gate chain (`bun run validate`). Only tests and gates establish that the change
   preserves behaviour.

## Measurements

`main` at `a131ba3` (2026-12-11), cloud container, 4 vCPU. Baseline is #80 at `253e2b15`.

| Symbol | Compiler refs (files) now | At #80 | Word-grep files now | Unresolved `.svelte` / text rows |
|---|---|---|---|---|
| `retentionCutoff` | 29 (10) | 29 (10) | 11 | 0 / 5 |
| `retentionSchedule` | 18 (7) | 18 (7) | 8 | 0 / 3 |
| `CRAWLABLE_QUERY` | 13 (5) | 13 (5) | 11 | 1 / 22 |
| `DAG_SHORT_LABELS` | 4 (2) | 4 (2) | 2 | 0 / 4 |
| `DYNAMIC_PUBLIC_ROUTES` | 6 (3) | 6 (3) | 7 | 1 / 18 |
| `checkHoneypot` | 16 (6) | 16 (6) | 6 | 0 / 7 |
| `normalizeIpKey` | 60 (20) | 60 (20) | 23 | 0 / 12 |
| `allowed` (barrel) | 15 (7) | 15 (7) | 125 | 32 / 290 |
| `denied` (barrel) | 20 (7) | 20 (7) | 27 | 10 / 74 |

Word grep is `rg -lw <name>` over `.ts` and `.svelte` in `src`, `mcp`, `scripts`,
`pattern-library`, as in #80. `CRAWLABLE_QUERY` gained one grep file since the baseline (11, was
10) and `denied` lost two (27, was 29) through later commits; the compiler counts did not move. The
residue columns sweep every tracked text file, which is wider than #80's grep. `allowed` resolves
to `abuse/decision.ts` with 17 other declarations of the name counted, and its consumer
`ai/budget.ts` is found only through the `abuse/index.ts` barrel.

Rename previews, `--alias propagate` / `keep`:

| Symbol | Edits (files) | Rows the compiler cannot edit |
|---|---|---|
| `normalizeIpKey` | 60 (20) / 25 (3) | 21 / 56: with `keep`, 17 importer files stay on the old name |
| `denied` | 20 (7) / 18 (6) | 103 / 105, 8 of the files protected |
| `CRAWLABLE_QUERY` | 13 (5) / 13 (5) | 41, including the CED contract strings and 18 rows in generated surfaces |

The propagate counts reproduce research §10 (60 edits in 20 files, 20 in 7, 13 in 5).

**Cost.** Each invocation builds the program from scratch: about 10 to 13 s (the program pulls in
some 13,000 source and declaration files, about 6.6 s of it plain program creation), then 0.3 to
1.3 s per query, the sweep of every tracked text file included. `rg -lw` answers in about
20 ms. No model-level saving is claimed: no agent trial was run (research §10 sets out the
smallest one).

## Limits

- `.svelte` files are not in the compiler's program. Their matches are listed, never resolved;
  a symbol used only in a Svelte template is found as text only.
- Strings, dynamic property access (`obj[name]`), `?raw` imports and generated SvelteKit
  `./$types` are invisible to the compiler and show up, if at all, as residue.
- The scope is `tsconfig.json`'s files plus tracked `.ts` files under `mcp/`, `scripts/` and
  `pattern-library/`. A file outside both is not searched.
- Resolution is by name, so a name that is a property in one place and an export in another can
  resolve to the export while the property stays a counted namesake.
- One query per process; there is no warm daemon on purpose.

Tests: `bun test scripts/quality/symbol-query.test.ts` (a fixture with a barrel, an ambiguous
name, a Svelte importer, generated and protected files). They are not part of `bun run validate`.
