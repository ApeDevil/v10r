# Reproducible artifact build: adoption guide

Two proofs, two sources: `scripts/patterns/build-derived.ts` (make again and compare) and `src/lib/wasm/kernel-manifest.test.ts` with `build-manifest.json`
(compare with what was recorded). The first is a script tied to the library, the second a test; write one function that returns problems instead.

1. One function makes all pages in memory: `Map<path, bytes>`. `build` writes the map and deletes what is not in it; `check` compares and writes nothing.
2. Compare both ways: in the map but not on disk is `missing`, on disk but not in the map is `unexpected`. The library looks at `*.md` in one folder only; walk the whole folder.
3. Compare bytes, not text.
4. No clock, no network, no absolute path, no `localeCompare`, no order of `readdir`: sort with `<`. Escape note text for HTML.
5. The manifest holds the toolchain and a SHA-256 for each source and each output, found by walking the folders. The library's build script lists its
   files by hand, so a new file goes unrecorded. No date in it. Write it last.
6. Check the manifest both ways too, sources and outputs. A changed source is a problem although the compiled file still equals its record.
7. Pinned means `@sha256:` and 64 hex digits. A tag can move.
8. A missing or broken manifest is a problem, and then nothing vouches for the compiled files: no proof for them.
9. Label honestly: `rebuilt` only for what was made again, `recorded` for the rest.
10. A root that does not exist must fail, not pass with nothing found.

**Added from the retest, not tested again**

- Without a valid manifest every compiled file is `unexpected` itself. Treat a manifest with empty lists as broken.
- `seal` records a toolchain that is not pinned; `check` reports it.
- Line endings: read sources so that CRLF and LF give the same page, and mark the generated folders `-text` in `.gitattributes`.
- A symbolic link in place of a file can pass a comparison of content; report it.
